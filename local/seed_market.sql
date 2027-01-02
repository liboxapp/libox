-- Second part of the local seed: everything a raffle needs before anybody can create one.
-- Runs after seed.sql, as the database owner: psql -v fixtures="$(cat fixtures.json)" -f seed_market.sql
--
-- It mirrors part A of the acceptance script of the database session
-- (mvp1_2026-12-26/aceptacion/sorteo.sql). The application can do none of this.
\set ON_ERROR_STOP on
SET client_min_messages = warning;

\set legal 'a2000000-0000-4000-8000-000000000001'
\set super 'a2000000-0000-4000-8000-000000000002'
\set cosigner 'a2000000-0000-4000-8000-000000000003'

-- What only the owner uses. The application has no access to this schema.
CREATE SCHEMA local_owner;

-- A second signature asked by one, signed by another and executed. The signed write goes right after it.
CREATE FUNCTION local_owner.sign(p_action TEXT, p_type TEXT, p_object TEXT, p_asks UUID, p_subrole TEXT, p_signs UUID, p_content JSONB)
RETURNS void LANGUAGE sql AS $f$
  SELECT ctx_firma_firmada(p_action, p_type, p_object, p_asks, p_subrole, p_signs, 'ADMIN_SUPER', p_contenido => p_content);
$f$;

-- Opens, suspends and resumes the market. The browser scenario calls it: the service cannot.
CREATE FUNCTION local_owner.set_market(p_to TEXT) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE
  m         markets%ROWTYPE;
  v_action  TEXT;
  v_content JSONB;
  v_reason  CONSTANT TEXT := 'Cambio del mercado en el entorno local';
  v_legal   CONSTANT UUID := 'a2000000-0000-4000-8000-000000000001';
  v_super   CONSTANT UUID := 'a2000000-0000-4000-8000-000000000002';
  v_other   CONSTANT UUID := 'a2000000-0000-4000-8000-000000000003';
BEGIN
  SELECT * INTO STRICT m FROM markets WHERE code = 'PE';
  v_action := CASE WHEN m.status = 'PLANNED' THEN 'MARKET_OPEN' WHEN p_to = 'ACTIVE' THEN 'MARKET_RESUME' ELSE 'MARKET_SUSPEND' END;
  v_content := jsonb_build_object('market_code', 'PE', 'config_version', 1, 'from_state', m.status, 'to_state', p_to, 'reason', v_reason);
  IF v_action = 'MARKET_OPEN' THEN
    PERFORM local_owner.sign(v_action, 'market', 'PE', v_legal, 'ADMIN_LEGAL_COMPLIANCE', v_super, v_content);
  ELSIF v_action = 'MARKET_SUSPEND' THEN
    v_content := v_content || '{"suspension_cause": null, "defect_scope": null}';
    PERFORM local_owner.sign(v_action, 'market', 'PE', v_super, 'ADMIN_SUPER', v_other, v_content);
  ELSE
    v_content := v_content || jsonb_build_object('suspension_cause', m.suspension_cause, 'defect_scope', m.defect_scope,
      'suspended_by', m.suspended_by, 'suspended_at', signature_instant(m.suspended_at), 'suspension_reason', m.suspension_reason);
    PERFORM local_owner.sign(v_action, 'market', 'PE', v_super, 'ADMIN_SUPER', v_other, v_content);
  END IF;
  IF v_action = 'MARKET_SUSPEND' THEN
    UPDATE markets SET status = p_to, suspended_at = now(), suspended_by = v_super, suspension_reason = v_reason WHERE code = 'PE';
  ELSE
    UPDATE markets SET status = p_to WHERE code = 'PE';
  END IF;
END $f$;

-- A minute goes by for the codes sent to an email or a phone: the clock of the database cannot be moved.
-- The tests call it, to sign up again without waiting.
CREATE FUNCTION local_owner.a_minute_later(p_email_hash TEXT, p_phone_hash TEXT) RETURNS void LANGUAGE sql AS $f$
  UPDATE identity_provisioning i
     SET last_send_at = i.last_send_at - interval '1 minute',
         send_times = ARRAY(SELECT sent - interval '1 minute' FROM unnest(i.send_times) WITH ORDINALITY AS s (sent, n) ORDER BY n)
   WHERE i.email_hash = p_email_hash OR i.phone_hash = p_phone_hash;
$f$;

-- The market: who collects, the fee of the entry level, open accounting periods and terms in days.
BEGIN;
INSERT INTO market_legal_requirements (id, market_code, requirement_key, gate_scope, blocks)
  VALUES (gen_random_uuid(), 'PE', 'PER_RAFFLE_AUTHORIZATION', 'none', 'PUBLICATION');
INSERT INTO collection_models (market_code, model, merchant_of_record, reason, impact_if_changed)
  VALUES ('PE', 'LIBOX_MERCHANT', 'LIBOX', 'La cuenta recaudadora es de LIBOX en el entorno local', 'Cambiaría la retención y la liquidación');
INSERT INTO fee_schedules (market_code, level, fee_bp, threshold_from, currency, active) VALUES ('PE', 'E0', 2000, 0, 'PEN', true);
-- From the month of Lima, which is the day the market opens with: on its last evening it is already the next one in UTC.
INSERT INTO accounting_periods (market_code, period_start, period_end, status)
  SELECT 'PE', d::date, (d + interval '1 month - 1 day')::date, 'OPEN'
    FROM date_trunc('month', market_calendar_day('America/Lima')) AS this_month,
         generate_series(this_month, this_month + interval '1 month', interval '1 month') d;
INSERT INTO market_prize_categories (market_code, category, enabled, delivery_sla_days, business_days) VALUES ('PE', 'P_A', true, 7, false);
INSERT INTO sla_definitions (market_code, sla_kind, scope_key, days, business_days) VALUES
  ('PE', 'CLAIM', 'VALUE_LE_3000', 7, false), ('PE', 'CLAIM', 'VALUE_3001_10000', 15, false), ('PE', 'CLAIM', 'VALUE_GT_10000', 30, false),
  ('PE', 'DELIVERY', 'P_A', 7, false), ('PE', 'SHIPPING_CHOICE', 'ALL', 7, false), ('PE', 'SHIPPING_CHOICE', 'GRACE', 7, false),
  ('PE', 'DISPUTE', 'ALL', 15, false), ('PE', 'PC_STAGE', 'ALL', 10, false), ('PE', 'SETTLEMENT_HOLD', 'ALL', 120, false),
  ('PE', 'REFUND_CHOICE', 'ESCALATION', 7, false), ('PE', 'REFUND_CHOICE', 'ORIGINAL_METHOD', 30, false);
COMMIT;

-- The staff of a raffle.
SELECT ctx_personal_otorga((p->>'id')::uuid, p->>'subrole', :'super', :'cosigner', NULL, 'revisa sorteos en el entorno local')
  FROM jsonb_array_elements(:'fixtures'::jsonb -> 'people') p
 WHERE p->>'subrole' IN ('SUPPORT_VALUATOR', 'ADMIN_LEGAL_COMPLIANCE', 'ADMIN_MODERATION') \g /dev/null

-- The documents of a raffle. [LEGAL→ABOGADO] The catalog has no template for its terms: this one is a trial.
INSERT INTO legal_documents (code, title, audience, acceptance_mode, owner_subrole, approver_subrole)
  VALUES ('BASES_DE_ENSAYO', 'Plantilla de bases de ensayo', 'INTERNAL', 'NONE', 'ADMIN_LEGAL_COMPLIANCE', 'ADMIN_SUPER');
SELECT ctx_legal_version(id::uuid, code, 1, :'legal', :'super')
  FROM (VALUES ('a3000000-0000-4000-8000-000000000003', 'RAFFLE_RULES'),
               ('a3000000-0000-4000-8000-000000000004', 'TITLE_AFFIDAVIT'),
               ('a3000000-0000-4000-8000-000000000005', 'BASES_DE_ENSAYO')) d (id, code) \g /dev/null

-- The kind of raffle, the category of its prize and the way to pay.
INSERT INTO capability_catalog (code, capability_kind, layers, hot_switchable)
  VALUES ('PAYCHANNEL_MERCADOPAGO_CREDIT_CARD', 'PAYMENT_CHANNEL', ARRAY['PLATFORM', 'MARKET'], true);
CREATE FUNCTION local_owner.enable(p_capability TEXT) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  PERFORM local_owner.sign('CAPABILITY_PLATFORM_ENABLE', 'platform_capability', p_capability,
    'a2000000-0000-4000-8000-000000000002', 'ADMIN_SUPER', 'a2000000-0000-4000-8000-000000000003',
    jsonb_build_object('capability', p_capability, 'enabled', true, 'reason', 'Se enciende en el entorno local'));
  INSERT INTO platform_capabilities (capability, enabled) VALUES (p_capability, true);
END $f$;
SELECT local_owner.enable(c) FROM unnest(ARRAY['T1', 'P_A', 'PAYCHANNEL_MERCADOPAGO_CREDIT_CARD']) c \g /dev/null
INSERT INTO market_capabilities (market_code, capability, enabled) VALUES ('PE', 'PAYCHANNEL_MERCADOPAGO_CREDIT_CARD', true);

-- The configuration, with the values of the acceptance script, and the market opens.
INSERT INTO market_config_versions (id, market_code, version, effective_from, config, config_hash, approved_by, approver_subrole, approval_reason)
  SELECT gen_random_uuid(), 'PE', 1, NULL, c, encode(sha256(convert_to(c::text, 'UTF8')), 'hex'), :'legal', 'ADMIN_LEGAL_COMPLIANCE',
         'Configuración del entorno local'
    FROM (SELECT $config${
      "currency": {"code": "PEN", "minor_unit": 2, "rounding_multiple": 1000},
      "identity": {"min_age_years": 18},
      "purchase": {"reservation_ttl_minutes": 30, "ticket_price_min": 100, "ticket_price_max": 5000000},
      "aml": {"tiers": [{"tier": 1, "from": 0, "to": null, "requirement": "L2_VERIFICATION"}]},
      "raffle_types": {"T1": true},
      "prize_categories": {"P_A": true},
      "raffle_type_params": {"_sale_window": {"max_sale_window_days": 30, "min_sale_window_hours": 24}},
      "claim_value_tiers": {"low_max": "3000.00", "mid_max": "10000.00"},
      "valuation_bands": [{"band": "V1", "up_to": 100000, "approver": "SUPPORT_VALUATOR"},
                          {"band": "V2", "up_to": 1000000, "approver": "SUPPORT_VALUATOR", "cosign": "ADMIN_MODERATION"},
                          {"band": "V3", "up_to": 5000000, "approver": "ADMIN_LEGAL_COMPLIANCE"},
                          {"band": "V4", "up_to": null, "approver": "ADMIN_LEGAL_COMPLIANCE", "second_signature": true}],
      "valuation_deviation": {"approvable_bp": 2000, "cosign_bp": 5000},
      "collection_multiple": {"ceiling_bp": 40000, "high_band_from_bp": 25000},
      "concentration": {"max_bp": 3000},
      "settlement": {"reserve_bp_by_level": {"N0": 800, "N1": 600, "N2": 400, "N3": 200}},
      "payment_channels": [{"provider": "mercadopago", "method": "credit_card", "fee": {"fee_bp": 350, "fixed_fee_amount": 100},
                            "fee_refunded_on_refund": false, "fee_refund_days": null, "chargeback_exposed": true}]
    }$config$::jsonb AS c) d;
SELECT local_owner.set_market('ACTIVE') \g /dev/null
