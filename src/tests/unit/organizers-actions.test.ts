import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseActor, createRaffle, registerIdentityResult, signUp, takeStep } from '@/app/organizadores/actions';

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
const PEOPLE = {
  people: [
    { id: ROSA, name: 'Rosa Quispe', role: 'Titular', verified: false, staff: false },
    { id: CARMEN, name: 'Carmen Salas', role: 'Cumplimiento', verified: false, staff: true },
  ],
};

const RAFFLE = {
  organizer: CLIENT, title: 'Sorteo de una bicicleta', slug: '', prize_title: 'Bicicleta', prize_description: 'Nueva',
  prize_value: '500', regime: 'EXISTENTE', target_net: '1,800.50', ticket_price: '10', ends_at: '2027-01-05T18:00',
  unclaimed_route: 'CANCEL',
};

const fetchMock = vi.fn<typeof fetch>();

/** The service answers who the people are, and then `body` to the action. */
const answer = (status: number, body: unknown) =>
  fetchMock
    .mockResolvedValueOnce(Response.json(PEOPLE))
    .mockResolvedValueOnce(Response.json(body, { status }));

/** What a form sends: the person its page shows, Carmen unless told otherwise, and its fields. */
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  data.set('actor', CARMEN);
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

const actorOfLastCall = () =>
  new Headers(fetchMock.mock.lastCall?.[1]?.headers).get('X-Libox-Local-Actor');

beforeEach(() => {
  vi.stubEnv('LIBOX_ENV', 'local');
  vi.stubEnv('LIBOX_API_URL', 'http://127.0.0.1:9999');
  vi.stubGlobal('fetch', fetchMock);
  jar.get.mockReturnValue({ value: CARMEN });
  request.host = 'localhost:3000';
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('outside the local environment', () => {
  it.each([
    ['chooseActor', () => chooseActor(ROSA)],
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
    vi.stubEnv('VERCEL', '1');
    await refuses();

    vi.stubEnv('VERCEL', '');
    for (const host of ['evil.example:3000', 'localhost.evil.example', '']) {
      request.host = host;
      await refuses();
    }
  });
});

describe('chooseActor', () => {
  it('keeps the person in a cookie of the section that scripts cannot read', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(PEOPLE));

    await chooseActor(ROSA);

    expect(jar.set).toHaveBeenCalledWith('libox_local_actor', ROSA, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/organizadores',
    });
  });

  it('ignores somebody who is not in the list', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(PEOPLE));

    await chooseActor('nobody');

    expect(jar.set).not.toHaveBeenCalled();
  });
});

describe('who acts', () => {
  it('is the person of the cookie', async () => {
    jar.get.mockReturnValue({ value: ROSA });
    answer(200, { status: 'PENDING' });

    await takeStep(null, form({ step: 'submit', organizer: CLIENT, actor: ROSA }));

    expect(actorOfLastCall()).toBe(ROSA);
  });

  it.each([undefined, { value: 'nobody' }])(
    'is somebody of the staff, who sees every organizer, with the cookie %o',
    async (cookie) => {
      jar.get.mockReturnValue(cookie);
      answer(200, { status: 'APPROVED' });

      await takeStep(null, form({ step: 'approve', organizer: CLIENT }));

      expect(actorOfLastCall()).toBe(CARMEN);
    },
  );
});

describe('a form of a tab that shows somebody else', () => {
  const nothingWasDone = () => {
    // The only call asks who the people are.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // Reading the page again would bring the other person in, and take the answer away.
    expect(revalidatePath).not.toHaveBeenCalled();
  };

  beforeEach(() => {
    fetchMock.mockResolvedValueOnce(Response.json(PEOPLE));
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

  it('registers no identity check', async () => {
    const state = await registerIdentityResult(null, form({ result: 'PASS', actor: ROSA }));

    expect(state).toEqual({ ok: false, message: expect.stringContaining('ya no está al día') });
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
  const ACCOUNTS = {
    raffle_id: 'r1', raffle_code: 'LBX-202612-AB12C', gross_required: pen('225063'), libox_fee: pen('45013'),
    client_net: pen('180050'), total_tickets: 226, trace_id: 't',
  };
  const sent = () => JSON.parse(String(fetchMock.mock.lastCall?.[1]?.body));

  it('sends the draft in cents, with the hour of Lima, and brings its accounts', async () => {
    answer(201, ACCOUNTS);

    const state = await createRaffle(null, form(RAFFLE));

    expect(fetchMock.mock.lastCall?.[0]).toBe('http://127.0.0.1:9999/api/v2/raffles');
    expect(sent()).toEqual({
      client_id: CLIENT, title: 'Sorteo de una bicicleta', slug: 'sorteo-de-una-bicicleta', target_net: pen('180050'),
      ticket_price: pen('1000'), unclaimed_route: 'CANCEL', ends_at: '2027-01-05T18:00:00-05:00',
      prize: { category: 'P_A', regime: 'EXISTENTE', title: 'Bicicleta', description: 'Nueva', declared_value: pen('50000') },
    });
    expect(state).toEqual({ created: {
      ...ACCOUNTS, title: 'Sorteo de una bicicleta', prize_title: 'Bicicleta', declared_value: pen('50000'),
      ticket_price: pen('1000'), ends_at: '2027-01-05T18:00:00-05:00', organizer: CLIENT, owner: CARMEN, status: 'DRAFT',
    } });
  });

  it('sends the address that was typed', async () => {
    answer(201, ACCOUNTS);

    await createRaffle(null, form({ ...RAFFLE, slug: 'mi-bici' }));

    expect(sent().slug).toBe('mi-bici');
  });

  it('gives the address back as it was typed, for it to follow the title that is sent next', async () => {
    answer(400, { error: { code: 'ERR_OPER_ARGUMENT', message: 'Revisa los importes', trace_id: 't' } });

    expect(await createRaffle(null, form(RAFFLE))).toMatchObject({ typed: { title: RAFFLE.title, slug: '' } });
  });

  it('asks to send the same again when nobody knows whether the raffle was created', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(PEOPLE)).mockRejectedValueOnce(new Error('timeout'));

    expect(await createRaffle(null, form(RAFFLE))).toMatchObject({ message: expect.stringContaining('sin cambiar nada') });
  });

  it('keeps everything when the address is taken, with the one it tried', async () => {
    const message = 'Esa dirección ya la usa otro sorteo. Elige otra.';
    answer(409, { error: { code: 'ERR_RAFFLE_SLUG_TAKEN', message, trace_id: 't' } });

    const typed: Partial<typeof RAFFLE> = { ...RAFFLE, slug: 'sorteo-de-una-bicicleta' };
    delete typed.organizer;
    expect(await createRaffle(null, form(RAFFLE))).toEqual({ message, typed });
  });

  it.each([
    [{ prize_value: '1.000' }, 'el valor del premio'],
    [{ target_net: 'mil' }, 'lo que quieres recibir'],
    [{ ticket_price: '' }, 'el precio del boleto'],
    [{ ends_at: '' }, 'fin de la venta'],
  ])('does not send %o, and says what to look at', async (fields, says) => {
    fetchMock.mockResolvedValueOnce(Response.json(PEOPLE));

    const state = await createRaffle(null, form({ ...RAFFLE, ...fields }));

    expect(state).toMatchObject({ message: expect.stringContaining(says), typed: fields });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('creates nothing from a tab that shows somebody else', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(PEOPLE));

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

  it('refuses a step it does not know', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(PEOPLE));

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

  it('keeps the name when the service rejects it', async () => {
    const message = 'Ya tienes un organizador. Ábrelo desde la lista.';
    answer(409, { error: { code: 'ERR_CLIENT_ALREADY_EXISTS', message, trace_id: 't' } });

    expect(await signUp(null, form({ display_name: 'Sorteos Rosa' }))).toEqual({
      message,
      displayName: 'Sorteos Rosa',
    });
  });
});
