-- Local seed for MVP1. Fictitious data only. Runs as the database owner, once, on a
-- freshly loaded schema: psql -v fixtures="$(cat fixtures.json)" -f seed.sql
--
-- It mirrors part A of the acceptance script of the database session
-- (mvp1_2026-12-26/aceptacion/organizador.sql). It never touches fsm_transitions and
-- never moves a state: approving and activating is what the service has to prove.
\set ON_ERROR_STOP on
SET client_min_messages = warning;

-- The login of the service. It owns nothing: everything it can do comes from libox_app.
CREATE ROLE libox_api LOGIN NOINHERIT;
GRANT libox_app TO libox_api;

\i /met/comun/contexto_legal.sql
\i /met/comun/contexto_personal.sql
\i /met/comun/contexto_firma.sql
\i /met/comun/contexto_organizador.sql

-- This month and the next one, in case the environment is left running overnight.
DO $$ BEGIN
  PERFORM ensure_partition(c.relname, m::date)
     FROM pg_class c, generate_series(date_trunc('month', CURRENT_DATE),
                                      date_trunc('month', CURRENT_DATE) + interval '1 month', interval '1 month') m
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'p';
END $$;

BEGIN;
INSERT INTO markets (code, name, currency, timezone, locale, status)
  VALUES ('PE', 'Perú', 'PEN', 'America/Lima', 'es-PE', 'PLANNED');
INSERT INTO market_legal_requirements (id, market_code, requirement_key, gate_scope, document_type, authority, blocks)
  VALUES (gen_random_uuid(), 'PE', 'ORGANIZER_RAFFLE_AUTHORIZATION', 'none', NULL, NULL, 'ONBOARDING');
INSERT INTO identity_providers (code, display_name, status, evidence_uri, evidence_date, activated_at, unit_cost_minor, unit_cost_ccy, priority)
  VALUES ('IDP_LOCAL', 'Proveedor simulado en local', 'ACTIVE', 'dossier://identidad/local', '2026-09-20', '2026-09-25 00:00+00', 180, 'PEN', 10);
INSERT INTO identity_provider_methods (provider_code, method_code, supported, source, verified_at) VALUES
  ('IDP_LOCAL', 'DOCUMENT', true, 'proveedor simulado del entorno local, sin ficha', '2026-09-20'),
  ('IDP_LOCAL', 'LIVENESS', true, 'proveedor simulado del entorno local, sin ficha', '2026-09-20'),
  ('IDP_LOCAL', 'DOCUMENT_LIVENESS', true, 'proveedor simulado del entorno local, sin ficha', '2026-09-20');
INSERT INTO market_identity_providers (market_code, provider_code, rank) VALUES ('PE', 'IDP_LOCAL', 1);
COMMIT;

-- Accounts: the people of fixtures.json, plus the staff that only the seed needs.
CREATE TEMP TABLE seed_people AS
  SELECT (p->>'id')::uuid AS id, p->>'name' AS name, p->>'email' AS email, p->>'subrole' AS subrole
    FROM jsonb_array_elements(:'fixtures'::jsonb -> 'people') p
  UNION ALL
  SELECT id::uuid, name, id || '@libox.test', NULL FROM (VALUES
    ('a2000000-0000-4000-8000-000000000001', 'seed legal'),
    ('a2000000-0000-4000-8000-000000000003', 'seed cosigner'),
    ('a2000000-0000-4000-8000-000000000004', 'seed bootstrap'),
    ('a2000000-0000-4000-8000-000000000005', 'Marta Huamán'),
    ('a2000000-0000-4000-8000-000000000006', 'seed bootstrap two')) AS staff (id, name);

-- The hash of an email is the one that the service looks for, with the test key of fixtures.json. The
-- other hashes and the *_enc columns hold plain test values: nobody looks for them or opens them.
CREATE EXTENSION pgcrypto;
INSERT INTO users (id, market_code, status, email_enc, email_hash, email_verified_at, phone_enc, phone_hash, birth_date_enc,
                   auth_issuer, auth_subject, document_type, document_number_hash)
  SELECT id, 'PE', 'ACTIVE', convert_to(id::text, 'UTF8'),
         encode(hmac(convert_to('email:' || email, 'UTF8'), decode(:'fixtures'::jsonb #>> '{test_keys,email}', 'hex'), 'sha256'), 'hex'), now(),
         convert_to(id::text, 'UTF8'), encode(sha256(convert_to('phone:' || id, 'UTF8')), 'hex'), convert_to('1990-01-01', 'UTF8'),
         'https://auth.libox.test', id::text, 'DNI', encode(sha256(convert_to('document:' || id, 'UTF8')), 'hex')
    FROM seed_people;
DROP EXTENSION pgcrypto;

-- One device per person, with the same id as the person: the service relies on that in local.
INSERT INTO devices (id, fingerprint, fingerprint_basis)
  SELECT id, encode(sha256(convert_to('device:' || id, 'UTF8')), 'hex'), 'INSTALL_ID' FROM seed_people;

-- Subroles, through the real guards. The base always warns about the first ADMIN_SUPER.
SET client_min_messages = error;
SELECT ctx_personal_otorga('a2000000-0000-4000-8000-000000000002', 'ADMIN_SUPER', 'a2000000-0000-4000-8000-000000000004',
         'a2000000-0000-4000-8000-000000000006', NULL, 'BOOTSTRAP acta de constitución del entorno local') \g /dev/null
SELECT ctx_personal_otorga('a2000000-0000-4000-8000-000000000003', 'ADMIN_SUPER', 'a2000000-0000-4000-8000-000000000002',
         'a2000000-0000-4000-8000-000000000004', NULL, 'segundo titular: firma lo que pide el primero') \g /dev/null
SELECT ctx_personal_otorga('a2000000-0000-4000-8000-000000000001', 'ADMIN_LEGAL_COMPLIANCE', 'a2000000-0000-4000-8000-000000000002',
         'a2000000-0000-4000-8000-000000000003', NULL, 'valida los documentos legales del entorno local') \g /dev/null
SELECT ctx_orga_aprobador_kyb(id, 'a2000000-0000-4000-8000-000000000002', 'a2000000-0000-4000-8000-000000000003')
  FROM seed_people WHERE subrole = 'ADMIN_COMPLIANCE' \g /dev/null
SELECT ctx_personal_otorga(id, 'ADMIN_RISK', 'a2000000-0000-4000-8000-000000000002', NULL, NULL, 'activa organizadores en el entorno local')
  FROM seed_people WHERE subrole = 'ADMIN_RISK' \g /dev/null
SET client_min_messages = warning;

-- What the accounts that people create have in the stand-in for Supabase Auth (backend/internal/localauth).
-- It is not in local_owner because it goes to the sandbox too, where the provider stops when nobody is there.
CREATE SCHEMA local_auth;
CREATE TABLE local_auth.accounts (
  id            UUID PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash BYTEA NOT NULL,
  sent_at       TIMESTAMPTZ,
  confirmed_at  TIMESTAMPTZ
);
GRANT USAGE ON SCHEMA local_auth TO libox_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON local_auth.accounts TO libox_api;

-- The two legal documents the owner accepts. Their ids are in fixtures.json too: libox_app cannot read them.
SELECT ctx_legal_version('a3000000-0000-4000-8000-000000000001', 'TERMS_OF_USE', 1,
         'a2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000002') \g /dev/null
SELECT ctx_legal_version('a3000000-0000-4000-8000-000000000002', 'BIOMETRIC_CONSENT', 1,
         'a2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000002') \g /dev/null
-- The other one that whoever signs up accepts.
SELECT ctx_legal_version('a3000000-0000-4000-8000-000000000006', 'PRIVACY_POLICY', 1,
         'a2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000002') \g /dev/null

-- One organizer already waiting, written as the application itself would write it.
\set marta 'a2000000-0000-4000-8000-000000000005'
\set trace 'a4000000-0000-4000-8000-000000000001'
SELECT encode(sha256(convert_to('document:' || :'marta', 'UTF8')), 'hex') AS marta_document \gset
SET SESSION AUTHORIZATION libox_app;
SELECT op_legal_document_accept(:'marta', d, NULL, encode(sha256(convert_to(d::text, 'UTF8')), 'hex'), :'marta', repeat('a', 64), '\x00', :'trace')
  FROM unnest(ARRAY['a3000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000002']::uuid[]) d \g /dev/null
SELECT * FROM op_identity_verification_record(NULL, :'marta', 'IDP_LOCAL', 'LOCAL-SEED-1', 'DOCUMENT_LIVENESS', 'PASS', 98.5,
                                              CURRENT_DATE + 900, :'marta_document', true, :'trace') \g /dev/null
UPDATE users SET verification_level = 'L2' WHERE id = :'marta';
INSERT INTO clients (id, market_code, legal_name, trade_name, entity_type, owner_user_id, owner_document_hash, trace_id)
  VALUES ('a5000000-0000-4000-8000-000000000001', 'PE', 'Marta Huamán', 'Sorteos Huamán', 'NATURAL', :'marta', :'marta_document', :'trace');
SELECT op_client_member_add(:'marta', 'a5000000-0000-4000-8000-000000000001', :'marta', 'CLIENT_OWNER') \g /dev/null
INSERT INTO client_kyb (id, client_id, legal_rep_user_id, submitted_by, beneficial_owner_enc, trace_id)
  VALUES ('a6000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000001', :'marta', :'marta', '\x00', :'trace');
RESET SESSION AUTHORIZATION;
