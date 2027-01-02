import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchTestAccounts } from '@/lib/auth';
import {
  activateOrganizer,
  approveKyb,
  createOrganizer,
  fetchOrganizer,
  fetchOrganizers,
  registerIdentity,
  submitKyb,
} from '@/lib/organizers/api';
import {
  clientStatusCopy,
  dateLabel,
  defaultExpiry,
  earliestExpiry,
  kybStatusCopy,
  organizerPath,
  personLabel,
} from '@/lib/organizers/copy';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: 'token' }) }) }));

const CLIENT = 'c1000000-0000-4000-8000-000000000001';

describe('status copy', () => {
  it.each([
    ['PENDING_KYB', 'Pendiente', 'waiting'],
    ['ACTIVE', 'Activo', 'good'],
    ['SUSPENDED', 'Suspendido', 'bad'],
    ['FROZEN', 'Congelado', 'bad'],
    ['CLOSED', 'Cerrado', 'neutral'],
  ])('describes the organizer status %s', (status, text, tone) => {
    expect(clientStatusCopy(status)).toEqual({ text, tone });
  });

  it.each([
    ['PENDING', 'Pendiente', 'waiting'],
    ['APPROVED', 'Aprobado', 'good'],
    ['REJECTED', 'Rechazado', 'bad'],
    ['EXPIRED', 'Vencido', 'bad'],
    [null, 'Sin presentar', 'neutral'],
  ])('describes the file status %s', (status, text, tone) => {
    expect(kybStatusCopy(status)).toEqual({ text, tone });
  });

  it('falls back to the raw code of an unknown status', () => {
    expect(clientStatusCopy('MERGED')).toEqual({ text: 'MERGED', tone: 'neutral' });
    expect(kybStatusCopy('ON_HOLD')).toEqual({ text: 'ON_HOLD', tone: 'neutral' });
  });

  it('does not take an inherited property for a status', () => {
    expect(clientStatusCopy('constructor')).toEqual({ text: 'constructor', tone: 'neutral' });
  });
});

describe('personLabel', () => {
  it('joins the name and the role', () => {
    expect(personLabel({ name: 'Rosa Quispe', role: 'Titular' })).toBe('Rosa Quispe · Titular');
    expect(personLabel({ name: 'Tu cuenta', role: '' })).toBe('Tu cuenta');
  });
});

describe('organizerPath', () => {
  const states = (status: string, kybStatus: string | null) =>
    organizerPath(status, kybStatus).map((step) => step.state);

  it('names the four steps in order', () => {
    expect(organizerPath('PENDING_KYB', null).map((step) => step.label)).toEqual([
      'Alta',
      'Expediente presentado',
      'Expediente aprobado',
      'Activo',
    ]);
  });

  it.each([
    ['PENDING_KYB', null, ['done', 'current', 'todo', 'todo']],
    ['PENDING_KYB', 'PENDING', ['done', 'done', 'current', 'todo']],
    ['PENDING_KYB', 'APPROVED', ['done', 'done', 'done', 'current']],
    ['ACTIVE', 'APPROVED', ['done', 'done', 'done', 'done']],
    ['PENDING_KYB', 'REJECTED', ['done', 'done', 'current', 'todo']],
    ['PENDING_KYB', 'EXPIRED', ['done', 'done', 'current', 'todo']],
  ])('places %s with file %s', (status, kybStatus, expected) => {
    expect(states(status, kybStatus)).toEqual(expected);
  });

  it('marks no step as current once the organizer is no longer pending', () => {
    expect(states('SUSPENDED', 'APPROVED')).toEqual(['done', 'done', 'done', 'todo']);
    expect(states('CLOSED', null)).toEqual(['done', 'todo', 'todo', 'todo']);
  });
});

describe('defaultExpiry', () => {
  it('is one year from today', () => {
    expect(defaultExpiry(new Date('2026-12-26T15:00:00Z'))).toBe('2027-12-26');
  });

  it('takes today from Lima, not from UTC', () => {
    expect(defaultExpiry(new Date('2027-01-01T03:00:00Z'))).toBe('2027-12-31');
  });

  it('moves February 29 to a date that exists', () => {
    expect(defaultExpiry(new Date('2028-02-29T15:00:00Z'))).toBe('2029-02-28');
  });
});

describe('earliestExpiry', () => {
  it.each([
    ['in the afternoon of Lima', '2026-12-26T20:00:00Z', '2026-12-27'],
    ['at night in Lima, when the day of the database is already the next one', '2026-12-27T01:16:00Z', '2026-12-28'],
    ['on the last day of the year', '2026-12-31T12:00:00Z', '2027-01-01'],
  ])('is the day after the one of the database, %s', (_when, now, expected) => {
    expect(earliestExpiry(new Date(now))).toBe(expected);
  });
});

describe('dateLabel', () => {
  it('writes the date as it is read in Peru', () => {
    expect(dateLabel('2026-12-28')).toBe('28/12/2026');
  });
});

describe('organizers API client', () => {
  const fetchMock = vi.fn<typeof fetch>();

  const answer = (status: number, body: unknown) =>
    fetchMock.mockResolvedValueOnce(Response.json(body, { status }));

  /** The only call made, with its headers and body already read. */
  const sent = () => {
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    const body = init?.body;
    return {
      url,
      method: init?.method,
      cache: init?.cache,
      bearer: new Headers(init?.headers).get('Authorization'),
      type: new Headers(init?.headers).get('Content-Type'),
      body: typeof body === 'string' ? JSON.parse(body) : undefined,
    };
  };

  beforeEach(() => {
    vi.stubEnv('LIBOX_API_URL', 'http://127.0.0.1:9999');
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('reads the test accounts without a session, because nobody has signed in yet', async () => {
    const accounts = { people: [{ name: 'Carmen Salas', role: 'Cumplimiento', email: 'carmen@libox.test', staff: true }], password: 'p', code: '1' };
    answer(200, accounts);

    expect(await fetchTestAccounts()).toEqual({ ok: true, data: accounts });
    expect(sent()).toMatchObject({
      url: 'http://127.0.0.1:9999/api/v2/local/people',
      method: 'GET',
      cache: 'no-store',
      bearer: null,
    });
  });

  it('lists the organizers that whoever is signed in can see', async () => {
    const clients = [
      { client_id: CLIENT, display_name: 'Sorteos Huamán', kind: 'NATURAL', market: 'PE', status: 'PENDING_KYB', kyb_status: null },
    ];
    answer(200, { clients });

    expect(await fetchOrganizers()).toEqual({ ok: true, data: clients });
    expect(sent()).toMatchObject({
      url: 'http://127.0.0.1:9999/api/v2/clients',
      method: 'GET',
      cache: 'no-store',
      bearer: 'Bearer token',
    });
  });

  it('keeps an identifier of the address inside its own path segment', async () => {
    answer(404, { error: { code: 'ERR_RESOURCE_NOT_FOUND', message: 'No encontramos lo que buscas.', trace_id: 't' } });

    await fetchOrganizer('a/b?c');

    expect(sent().url).toBe('http://127.0.0.1:9999/api/v2/clients/a%2Fb%3Fc');
  });

  it.each([
    ['registerIdentity', () => registerIdentity('PASS'), '/local/identity-verifications', { result: 'PASS' }],
    [
      'createOrganizer',
      () => createOrganizer('Sorteos Rosa'),
      '/clients',
      { kind: 'NATURAL', market: 'PE', display_name: 'Sorteos Rosa' },
    ],
    [
      'approveKyb',
      () => approveKyb(CLIENT, 'Completo', '2027-12-26'),
      `/clients/${CLIENT}/kyb/decisions`,
      { outcome: 'APPROVED', reason: 'Completo', expires_on: '2027-12-26' },
    ],
    [
      'activateOrganizer',
      () => activateOrganizer(CLIENT, 'Revisado'),
      `/clients/${CLIENT}/activation`,
      { reason: 'Revisado' },
    ],
  ])('%s sends exactly what the service accepts', async (_name, call, path, body) => {
    answer(200, {});

    expect((await call()).ok).toBe(true);
    expect(sent()).toEqual({
      url: `http://127.0.0.1:9999/api/v2${path}`,
      method: 'POST',
      cache: 'no-store',
      bearer: 'Bearer token',
      type: 'application/json',
      body,
    });
  });

  it('submits the file without a body', async () => {
    answer(202, { verification_id: 'v', status: 'PENDING', trace_id: 't' });

    expect((await submitKyb(CLIENT)).ok).toBe(true);
    expect(sent()).toMatchObject({
      url: `http://127.0.0.1:9999/api/v2/clients/${CLIENT}/kyb`,
      method: 'POST',
      bearer: 'Bearer token',
      body: undefined,
    });
  });

  it('returns a rejection with the message of the service, as it came', async () => {
    const message = 'Quien actúa no tiene permiso para esta acción.';
    answer(403, { error: { code: 'ERR_RBAC_FORBIDDEN', message, trace_id: 't' } });

    expect(await approveKyb(CLIENT, 'Completo', '2027-12-26')).toEqual({
      ok: false,
      status: 403,
      code: 'ERR_RBAC_FORBIDDEN',
      message,
    });
  });

  it('turns a network failure into a result', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));

    expect(await fetchOrganizers()).toEqual({
      ok: false,
      status: 0,
      code: 'ERR_UNREACHABLE',
      message: 'El servicio no responde. Vuelve a intentarlo.',
    });
  });

  it('gives up on a service that takes more than ten seconds', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
    fetchMock.mockImplementationOnce(async (_url, init) => {
      init?.signal?.throwIfAborted();
      return Response.json({ clients: [] });
    });

    expect(await fetchOrganizers()).toMatchObject({ ok: false, code: 'ERR_UNREACHABLE' });
    expect(timeout).toHaveBeenCalledWith(10_000);
  });

  it.each([502, 200])('turns a %s answer that is not JSON into a result', async (status) => {
    fetchMock.mockResolvedValueOnce(new Response('<html>Bad gateway</html>', { status }));

    expect(await fetchOrganizers()).toEqual({
      ok: false,
      status,
      code: 'ERR_UNREADABLE',
      message: 'El servicio respondió algo que no entendemos. Vuelve a intentarlo.',
    });
  });
});
