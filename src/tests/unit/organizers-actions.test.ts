import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRaffle, registerIdentityResult, signUp, takeStep } from '@/app/organizadores/actions';
import { SESSION_OVER } from '@/lib/sign-in';

const { jar, request, revalidatePath } = vi.hoisted(() => ({
  jar: { get: vi.fn(), set: vi.fn() },
  request: { host: '' },
  revalidatePath: vi.fn(),
}));

vi.mock('next/headers', () => ({ cookies: async () => jar, headers: async () => new Headers(request) }));
vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));

const ROSA = 'a1000000-0000-4000-8000-000000000001';
const CARMEN = 'a1000000-0000-4000-8000-000000000003';
const CLIENT = 'c1000000-0000-4000-8000-000000000001';
const SESSION = { user_id: CARMEN, name: 'Carmen Salas', role: 'Cumplimiento', verified: false, staff: true, trace_id: 't' };

const RAFFLE = {
  organizer: CLIENT, title: 'Sorteo de una bicicleta', slug: '', prize_title: 'Bicicleta', prize_description: 'Nueva',
  prize_value: '500', regime: 'EXISTENTE', target_net: '1,800.50', ticket_price: '10', ends_at: '2027-01-05T18:00',
  unclaimed_route: 'CANCEL',
};

const fetchMock = vi.fn<typeof fetch>();

/** The service answers who is signed in, and then `body` to the action. */
const answer = (status: number, body: unknown) =>
  fetchMock
    .mockResolvedValueOnce(Response.json(SESSION))
    .mockResolvedValueOnce(Response.json(body, { status }));

/** What a form sends: the person its page shows, Carmen unless told otherwise, and its fields. */
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  data.set('actor', CARMEN);
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

beforeEach(() => {
  vi.stubEnv('LIBOX_ENV', 'local');
  vi.stubEnv('RENDER', '');
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('LIBOX_API_URL', 'http://127.0.0.1:9999');
  vi.stubGlobal('fetch', fetchMock);
  jar.get.mockReturnValue({ value: 'token' });
  request.host = 'localhost:3000';
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('outside the local environment', () => {
  it.each([
    ['registerIdentityResult', () => registerIdentityResult(null, form({ result: 'PASS' }))],
    ['signUp', () => signUp(null, form({ display_name: 'Sorteos Rosa' }))],
    ['takeStep', () => takeStep(null, form({ step: 'submit', organizer: CLIENT }))],
    ['createRaffle', () => createRaffle(null, form(RAFFLE))],
  ])('%s refuses without calling the service', async (_name, act) => {
    const refuses = async () => {
      await expect(act()).rejects.toThrow('NOT_FOUND');
      expect(fetchMock).not.toHaveBeenCalled();
      expect(jar.set).not.toHaveBeenCalled();
    };

    vi.stubEnv('LIBOX_ENV', 'production');
    await refuses();

    vi.stubEnv('LIBOX_ENV', 'local');
    for (const [platform, value] of Object.entries({ RENDER: 'true', VERCEL: '1' })) {
      vi.stubEnv(platform, value);
      await refuses();
      vi.stubEnv(platform, '');
    }

    for (const host of ['evil.example:3000', 'localhost.evil.example', '']) {
      request.host = host;
      await refuses();
    }
  });
});

describe('a form sent when the session is over', () => {
  it.each([
    ['takeStep', () => takeStep(null, form({ step: 'approve', organizer: CLIENT, reason: 'Completo' })), { typed: { approve: { reason: 'Completo' } } }],
    ['signUp', () => signUp(null, form({ display_name: 'Sorteos Rosa' })), { displayName: 'Sorteos Rosa' }],
    ['createRaffle', () => createRaffle(null, form(RAFFLE)), { typed: { title: RAFFLE.title } }],
  ])('%s says so, keeps what was typed and leaves the page alone', async (_name, act, typed) => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: { code: 'ERR_AUTH_TOKEN_EXPIRED', message: 'No.', trace_id: 't' } }, { status: 401 }));

    expect(await act()).toMatchObject({ message: SESSION_OVER, ...typed });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('a form of a tab that shows somebody else', () => {
  const nothingWasDone = () => {
    // The only call asks who is signed in.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // Reading the page again would bring the other person in, and take the answer away.
    expect(revalidatePath).not.toHaveBeenCalled();
  };

  beforeEach(() => {
    fetchMock.mockResolvedValueOnce(Response.json(SESSION));
  });

  it('takes no step, says who acts now and keeps what was typed', async () => {
    const state = await takeStep(
      null,
      form({ step: 'approve', organizer: CLIENT, reason: 'Completo', expires_on: '2027-12-26', actor: ROSA }),
    );

    expect(state).toEqual({
      step: 'approve',
      ok: false,
      message: expect.stringContaining('Carmen Salas · Cumplimiento'),
      typed: { approve: { reason: 'Completo', expiresOn: '2027-12-26' } },
    });
    nothingWasDone();
  });

  it('registers no identity check, and keeps the result', async () => {
    const state = await registerIdentityResult(null, form({ result: 'PASS', actor: ROSA }));

    expect(state).toEqual({ ok: false, message: expect.stringContaining('ya no está al día'), result: 'PASS' });
    nothingWasDone();
  });

  it('signs up no organizer, and keeps the name', async () => {
    const state = await signUp(null, form({ display_name: 'Sorteos Rosa', actor: ROSA }));

    expect(state).toEqual({ message: expect.stringContaining('ya no está al día'), displayName: 'Sorteos Rosa' });
    nothingWasDone();
  });
});

describe('createRaffle', () => {
  const pen = (amount: string) => ({ amount, currency: 'PEN' });
  const sent = () => JSON.parse(String(fetchMock.mock.lastCall?.[1]?.body));

  it('sends the draft in cents, with the hour of Lima, and says which raffle it is', async () => {
    answer(201, { raffle_id: 'r1' });

    const state = await createRaffle(null, form(RAFFLE));

    expect(fetchMock.mock.lastCall?.[0]).toBe('http://127.0.0.1:9999/api/v2/raffles');
    expect(sent()).toEqual({
      client_id: CLIENT, title: 'Sorteo de una bicicleta', slug: 'sorteo-de-una-bicicleta', target_net: pen('180050'),
      ticket_price: pen('1000'), unclaimed_route: 'CANCEL', ends_at: '2027-01-05T18:00:00-05:00',
      prize: { category: 'P_A', regime: 'EXISTENTE', title: 'Bicicleta', description: 'Nueva', declared_value: pen('50000') },
    });
    expect(state).toEqual({ created: 'r1' });
    // The list of the organizer has one more.
    expect(revalidatePath).toHaveBeenCalledOnce();
  });

  it('sends the address that was typed', async () => {
    answer(201, { raffle_id: 'r1' });

    await createRaffle(null, form({ ...RAFFLE, slug: 'mi-bici' }));

    expect(sent().slug).toBe('mi-bici');
  });

  it('gives the address back as it was typed, for it to follow the title that is sent next', async () => {
    answer(400, { error: { code: 'ERR_OPER_ARGUMENT', message: 'Revisa los importes', trace_id: 't' } });

    expect(await createRaffle(null, form(RAFFLE))).toMatchObject({ typed: { title: RAFFLE.title, slug: '' } });
  });

  it('asks to send the same again when nobody knows whether the raffle was created', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(SESSION)).mockRejectedValueOnce(new Error('timeout'));

    expect(await createRaffle(null, form(RAFFLE))).toMatchObject({ message: expect.stringContaining('sin cambiar nada') });
  });

  it('keeps everything when the address is taken, with the one it tried', async () => {
    const message = 'Esa dirección ya la usa otro sorteo. Elige otra.';
    answer(409, { error: { code: 'ERR_RAFFLE_SLUG_TAKEN', message, trace_id: 't' } });

    const typed: Partial<typeof RAFFLE> = { ...RAFFLE, slug: 'sorteo-de-una-bicicleta' };
    delete typed.organizer;
    expect(await createRaffle(null, form(RAFFLE))).toEqual({ message, typed, problems: { slug: message } });
  });

  it.each([
    [{ prize_value: '1.000' }, 'con punto para los céntimos'],
    [{ target_net: 'mil' }, 'con punto para los céntimos'],
    [{ ticket_price: '' }, 'el precio del boleto'],
    [{ ends_at: '' }, 'fin de la venta'],
  ])('does not send %o, and says it of that field', async (fields, says) => {
    fetchMock.mockResolvedValueOnce(Response.json(SESSION));

    const state = await createRaffle(null, form({ ...RAFFLE, ...fields }));

    const problem = expect.stringContaining(says);
    expect(state).toMatchObject({ message: problem, problems: { [Object.keys(fields)[0]]: problem }, typed: fields });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('says all that is wrong at once, and keeps what was typed', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(SESSION));

    const state = await createRaffle(null, form({ ...RAFFLE, title: ' ', prize_value: '1500', ends_at: '2020-01-05T18:00' }));

    expect(state).toMatchObject({ message: 'No se envió: hay 3 campos por corregir.', typed: { prize_title: RAFFLE.prize_title, prize_value: '1500' } });
    expect(Object.keys(state && 'problems' in state ? (state.problems ?? {}) : {})).toEqual(['prize_value', 'title', 'ends_at']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  // The service would take it, and then nobody could approve its value.
  it.each(['1,000.01', '1500', '99999999999999999999'])('does not send a prize of %s, and says how much is approved today', async (prize) => {
    fetchMock.mockResolvedValueOnce(Response.json(SESSION));

    const state = await createRaffle(null, form({ ...RAFFLE, prize_value: prize }));

    expect(state).toMatchObject({ message: expect.stringContaining('más de S/ 1,000'), typed: { prize_value: prize, title: RAFFLE.title } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends a prize of the very limit', async () => {
    answer(201, { raffle_id: 'r1' });

    expect(await createRaffle(null, form({ ...RAFFLE, prize_value: '1,000.00' }))).toEqual({ created: 'r1' });
    expect(sent().prize.declared_value).toEqual(pen('100000'));
  });

  it('creates nothing from a tab that shows somebody else', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(SESSION));

    const state = await createRaffle(null, form({ ...RAFFLE, actor: ROSA }));

    expect(state).toMatchObject({ message: expect.stringContaining('ya no está al día'), typed: { title: RAFFLE.title } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('takeStep', () => {
  it('returns the rejection with what was typed, and reads the page again', async () => {
    const message = 'Quien actúa no tiene permiso para esta acción.';
    answer(403, { error: { code: 'ERR_RBAC_FORBIDDEN', message, trace_id: 't' } });

    const state = await takeStep(
      null,
      form({ step: 'approve', organizer: CLIENT, reason: 'Completo', expires_on: '2027-12-26' }),
    );

    expect(state).toEqual({
      step: 'approve',
      ok: false,
      message,
      typed: { approve: { reason: 'Completo', expiresOn: '2027-12-26' } },
    });
    expect(revalidatePath).toHaveBeenCalledWith('/organizadores', 'layout');
  });

  it('keeps what was typed in the form of the other step', async () => {
    const approve = { reason: 'Completo', expiresOn: '2027-12-26' };
    answer(409, { error: { code: 'ERR_CLIENT_KYB_REQUIRED', message: 'Falta', trace_id: 't' } });

    const state = await takeStep(
      { step: 'approve', ok: false, message: 'No', typed: { approve } },
      form({ step: 'activate', organizer: CLIENT, reason: 'Revisado' }),
    );

    expect(state?.typed).toEqual({ approve, activate: { reason: 'Revisado', expiresOn: '' } });
  });

  // The page, which is read again, says then whether it is done.
  it('still does not know whether a step was done when it is sent again and refused', async () => {
    const lost = { step: 'submit', ok: false, lost: true, message: 'Algo falló', typed: {} };
    const refused = { error: { code: 'ERR_KYB_ALREADY_SUBMITTED', message: 'Ya presentaste el expediente.', trace_id: 't' } };

    answer(409, refused);
    expect(await takeStep(lost, form({ step: 'submit', organizer: CLIENT }))).toMatchObject({ ok: false, lost: true });
    answer(409, refused);
    expect((await takeStep(lost, form({ step: 'activate', organizer: CLIENT, reason: 'Revisado' })))?.lost).toBeUndefined();
    answer(200, {});
    expect((await takeStep(lost, form({ step: 'submit', organizer: CLIENT })))?.lost).toBeUndefined();
  });

  it('does not send an approval without its reason and its date, and says it of each', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(SESSION));

    expect(await takeStep(null, form({ step: 'approve', organizer: CLIENT, reason: '', expires_on: '' }))).toMatchObject({
      ok: false, problems: { reason: 'Escribe el motivo.', expires_on: expect.stringContaining('la fecha') },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('says next to the reason that it is too short, which only the service knows', async () => {
    const message = 'Explica el motivo con más detalle.';
    answer(400, { error: { code: 'ERR_CLIENT_REASON_REQUIRED', message, trace_id: 't' } });

    expect(await takeStep(null, form({ step: 'activate', organizer: CLIENT, reason: 'Corto' }))).toMatchObject({ message, problems: { reason: message } });
  });

  it('refuses a step it does not know', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(SESSION));

    await expect(takeStep(null, form({ step: 'close', organizer: CLIENT }))).rejects.toThrow('NOT_FOUND');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('sign-up', () => {
  it('says that the identity check did not pass', async () => {
    answer(200, { verified: false, trace_id: 't' });

    const state = await registerIdentityResult(null, form({ result: 'FAIL' }));

    expect(state?.message).toContain('no pasó');
  });

  it('says that the identity check passed, and reads the page again', async () => {
    answer(200, { verified: true, trace_id: 't' });

    const state = await registerIdentityResult(null, form({ result: 'PASS' }));

    expect(state).toEqual({ ok: true, message: 'Tu identidad quedó verificada.' });
    expect(revalidatePath).toHaveBeenCalledWith('/organizadores', 'layout');
  });

  it('opens the page of the new organizer', async () => {
    answer(201, { client_id: CLIENT, display_name: 'Sorteos Rosa', status: 'PENDING_KYB', trace_id: 't' });

    await expect(signUp(null, form({ display_name: 'Sorteos Rosa' }))).rejects.toThrow(
      `REDIRECT /organizadores/${CLIENT}`,
    );
  });

  it.each([
    ['a result', () => registerIdentityResult(null, form({ result: '' })), { result: expect.stringContaining('Elige') }],
    ['a name', () => signUp(null, form({ display_name: '  ' })), { display_name: 'Escribe el nombre comercial.' }],
  ])('does not send a form without %s', async (_what, act, problems) => {
    fetchMock.mockResolvedValueOnce(Response.json(SESSION));

    expect(await act()).toMatchObject({ message: Object.values(problems)[0], problems });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the name when the service rejects it', async () => {
    const message = 'Ya tienes un organizador. Ábrelo desde la lista.';
    answer(409, { error: { code: 'ERR_CLIENT_ALREADY_EXISTS', message, trace_id: 't' } });

    expect(await signUp(null, form({ display_name: 'Sorteos Rosa' }))).toEqual({
      message,
      displayName: 'Sorteos Rosa',
    });
  });
});
