import { execFileSync } from 'node:child_process';

function runAsOwner(sql: string): string {
  const container = process.env.LIBOX_E2E_CONTAINER;
  if (!container) {
    throw new Error('LIBOX_E2E_CONTAINER is not set. Run the scenario with `make e2e`.');
  }
  return execFileSync(
    'docker',
    [
      'exec', '-u', 'postgres', container,
      'psql', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-d', 'mod_esquema',
      '-c', sql,
    ],
    { encoding: 'utf8' },
  );
}

/**
 * Runs a query as the owner of the database, inside the container of `make e2e`.
 * The application cannot read transitions, events or audit: only the owner can.
 */
export function queryAsOwner<Row>(sql: string): Row[] {
  return JSON.parse(runAsOwner(`SELECT COALESCE(json_agg(q), '[]') FROM (${sql}) q`)) as Row[];
}

/**
 * Suspends or resumes the market with the function of local/seed_market.sql. This and aMinuteLater
 * are all that a scenario writes as the owner: the application cannot do it.
 */
export function setMarket(status: 'ACTIVE' | 'SUSPENDED_L1'): void {
  runAsOwner(`SELECT local_owner.set_market('${status}')`);
}

/** As if a minute had gone by since the last code sent to that email or that phone. */
export function aMinuteLater(emailHash: string, phoneHash: string): void {
  runAsOwner(`SELECT local_owner.a_minute_later('${emailHash}', '${phoneHash}')`);
}

export type Trail = {
  trigger_code: string;
  from_state: string;
  to_state: string;
  actor_id: string;
  actor_subrole: string;
  events: number;
  audits: number;
};

/** Every transition of an organizer and of its KYB file, with its event and its audit. */
export function trailOf(organizer: string): Trail[] {
  return queryAsOwner<Trail>(`
    SELECT t.trigger_code, t.from_state, t.to_state, t.actor_id, t.actor_subrole,
           (SELECT count(*) FROM event_outbox e
             WHERE e.aggregate_id = t.entity_id AND e.trace_id = t.trace_id AND e.actor_id = t.actor_id) AS events,
           (SELECT count(*) FROM audit_events a
             WHERE a.id = t.audit_event_id AND a.entity_id = t.entity_id AND a.actor_id = t.actor_id) AS audits
      FROM state_transitions t
     WHERE t.entity_id IN (
             SELECT c.id FROM clients c WHERE c.trade_name = '${organizer}'
             UNION ALL
             SELECT k.id FROM client_kyb k JOIN clients c ON c.id = k.client_id WHERE c.trade_name = '${organizer}')
     ORDER BY t.trigger_code DESC`);
}
