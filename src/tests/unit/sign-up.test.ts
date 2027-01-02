import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { confirmEmail, createAccount, sendAnotherCode } from '@/app/crear-cuenta/actions';
import ConfirmPage from '@/app/crear-cuenta/codigo/page';
import SignUpPage from '@/app/crear-cuenta/page';
import SignInPage from '@/app/ingresar/page';
import { EMAIL_FORM, EMAIL_MAX_BYTES, PASSWORD_LIMITS, phoneOf, TEST_DOMAIN } from '@/lib/sign-up';
import { markOf } from '@/lib/sign-up-api';

const { jar, sent: headersSent, revalidatePath } = vi.hoisted(() => ({
  jar: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
  sent: {} as Record<string, string>,
  revalidatePath: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('next/headers', () => ({ cookies: async () => jar, headers: async () => new Headers(headersSent) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));

const CHALLENGE = 'c1000000-0000-4000-8000-000000000001';
const HASH = '0123456789abcdef'.repeat(4);
const TERMS = { code: 'TERMS_OF_USE', title: 'Términos de uso', version: 1, document_version_id: 'v1', evidence_hash: HASH };
const PRIVACY = { code: 'PRIVACY_POLICY', title: 'Política de privacidad', version: 3, document_version_id: 'v2', evidence_hash: HASH };
const NEEDED = { min_age_years: 18, market_timezone: 'America/Lima', documents: [TERMS, PRIVACY] };
const PEOPLE = { people: [], password: 'p', code: '123456' };
const BACK = '/organizadores/sorteos/r1/comprar';
const VOLVER = `volver=${encodeURIComponent(BACK)}`;
const COOKIE = { name: 'libox_signup', httpOnly: true, sameSite: 'lax', path: '/crear-cuenta', secure: false, maxAge: 3600 };

const fetchMock = vi.fn<typeof fetch>();
const answer = (status: number, body: unknown) => fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
const refusal = (status: number, code: string) => answer(status, { error: { code, message: 'Lo que dice el servicio.', trace_id: 't' } });
const sentTo = (path: string) => {
  const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith(path));
  return call && { body: JSON.parse(String(call[1]?.body)), headers: new Headers(call[1]?.headers) };
};

/** What each address of the service answers, for the pages that ask several at once. */
const service = (answers: Record<string, [number, unknown]>) =>
  fetchMock.mockImplementation(async (url) => {
    const [status, body] = Object.entries(answers).find(([path]) => String(url).endsWith(path))?.[1] ?? [404, null];
    return Response.json(body, { status });
  });

const holding = (held: Record<string, string>) => jar.get.mockImplementation((name: string) => held[name] && { name, value: held[name] });

/** What the page of the code sends, and the cookie that goes with it. */
const MARK = { alta: markOf(CHALLENGE) };

const FILLED = {
  volver: BACK, email: ' ana@libox.test ', phone: '987 654 321', birth_date: '1990-02-28', password: 'una clave larga',
  'accept:TERMS_OF_USE': `v1 ${HASH}`, 'accept:PRIVACY_POLICY': `v2 ${HASH}`,
};

function form(fields: Record<string, string | undefined>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) if (value !== undefined) data.set(name, value);
  if ('email' in fields) for (const { code } of NEEDED.documents) data.append('document', code);
  return data;
}

const asked = (params: Record<string, string>) => ({ params: Promise.resolve({}), searchParams: Promise.resolve(params) });

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2027-01-02T04:30:00Z'), toFake: ['Date'] }); // still the first in Lima
  vi.stubEnv('LIBOX_ENV', 'local');
  vi.stubEnv('RENDER', '');
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('LIBOX_API_URL', 'http://127.0.0.1:9999');
  vi.stubGlobal('fetch', fetchMock);
  Object.assign(headersSent, { host: 'localhost:3000', 'x-forwarded-for': '203.0.113.9', 'user-agent': 'a browser' });
  holding({});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('phoneOf', () => {
  it.each([
    ['987654321', '+51987654321'],
    ['987 654 321', '+51987654321'],
    ['+51 987-654-321', '+51987654321'],
    ['51987654321', '+51987654321'],
  ])('reads %s', (typed, phone) => expect(phoneOf(typed)).toBe(phone));

  it.each(['', '12345', '98765432', '9876543210', '014567890', '+51 1 4567890', '+56 912345678', '+987654321', 'nueve ocho siete'])(
    'does not read %j', (typed) => expect(phoneOf(typed)).toBeNull(),
  );
});

describe('what the service admits', () => {
  const source = readFileSync('backend/internal/signup/service.go', 'utf8');
  it.each(Object.entries(PASSWORD_LIMITS))('%s is the one of the service', (name, limit) => {
    expect(source).toMatch(new RegExp(`\\b${name}\\s+= ${limit}\\b`));
  });

  it('is an email with the form of the service', () => {
    const form = readFileSync('backend/internal/pii/pii.go', 'utf8').match(/emailPattern = regexp\.MustCompile\(`\\A(.+)\\z`\)/)?.[1];
    expect(EMAIL_FORM.source).toBe(`^${form}$`);
    expect(readFileSync('backend/internal/pii/pii.go', 'utf8')).toMatch(new RegExp(`maxEmailBytes = ${EMAIL_MAX_BYTES}\\b`));
  });

  it('is only emails of its domain', () => expect(source).toContain(`testDomain       = "${TEST_DOMAIN}"`));
});

describe('creating an account', () => {
  it('sends what was typed in its form, and goes on to the code', async () => {
    answer(202, { challenge_id: CHALLENGE, message: 'm', trace_id: 't' });
    await expect(createAccount(null, form(FILLED))).rejects.toThrow(new Error(`REDIRECT /crear-cuenta/codigo?${VOLVER}`));
    const sent = sentTo('/auth/register');
    expect(sent?.body).toEqual({
      email: 'ana@libox.test', phone: '+51987654321', birth_date: '1990-02-28', password: 'una clave larga',
      accepted_documents: [{ document_version_id: 'v1', evidence_hash: HASH }, { document_version_id: 'v2', evidence_hash: HASH }],
    });
    expect(jar.set).toHaveBeenCalledExactlyOnceWith({ ...COOKIE, value: CHALLENGE });
  });

  it('says who it is for, and not that the web calls', async () => {
    answer(202, { challenge_id: CHALLENGE, message: 'm', trace_id: 't' });
    await expect(createAccount(null, form(FILLED))).rejects.toThrow('REDIRECT');
    const headers = sentTo('/auth/register')!.headers;
    expect(headers.get('X-Forwarded-For')).toBe('203.0.113.9');
    expect(headers.get('User-Agent')).toBe('a browser');
    expect(headers.has('Authorization')).toBe(false);
  });

  it('leaves the password as it was typed', async () => {
    answer(202, { challenge_id: CHALLENGE, message: 'm', trace_id: 't' });
    await expect(createAccount(null, form({ ...FILLED, password: '  con espacios  ' }))).rejects.toThrow('REDIRECT');
    expect(sentTo('/auth/register')?.body.password).toBe('  con espacios  ');
  });

  it('says all that is wrong at once, and sends nothing', async () => {
    const state = await createAccount(null, form({ ...FILLED, email: '', phone: '', birth_date: '', password: '', 'accept:TERMS_OF_USE': undefined }));
    expect(state?.problems).toEqual({
      email: 'Escribe tu correo.',
      phone: 'Escribe tu celular.',
      birth_date: 'Escribe tu fecha de nacimiento.',
      password: 'Escribe una contraseña.',
      'accept:TERMS_OF_USE': 'Para crear tu cuenta tienes que aceptar este documento.',
    });
    expect(state?.message).toBe('No se envió: hay 5 campos por corregir.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['email', 'ana', 'Escribe un correo válido, como nombre@correo.com.'],
    ['email', 'ana,maria@libox.test', 'Escribe un correo válido, como nombre@correo.com.'],
    ['email', `${'a'.repeat(244)}@libox.test`, 'Escribe un correo válido, como nombre@correo.com.'],
    ['email', 'muñoz@libox.test', 'Escribe el correo sin tildes ni eñes.'],
    ['email', 'ana@gmail.com', 'Aquí solo valen correos inventados que terminen en @libox.test.'],
    ['phone', '12345', 'Escribe los 9 números de tu celular, que empiezan por 9.'],
    ['birth_date', '2027-01-02', 'Revisa la fecha: todavía no llega.'],
    ['birth_date', '1899-12-31', 'Revisa el año de tu nacimiento.'],
    ['password', 'once letras', 'Usa 12 caracteres como mínimo.'],
    ['password', '🎲'.repeat(11), 'Usa 12 caracteres como mínimo.'],
    ['password', 'ñ'.repeat(37), 'Acorta la contraseña: admite 72 caracteres, y menos si lleva tildes o emojis.'],
  ])('says what is wrong with the field %s: %s', async (name, typed, problem) => {
    const state = await createAccount(null, form({ ...FILLED, [name]: typed }));
    expect(state?.problems).toEqual({ [name]: problem });
    expect(state?.message).toBe(problem);
  });

  it.each([
    ['email', 'ANA@LIBOX.TEST'],
    ['email', `${'a'.repeat(243)}@libox.test`],
    ['birth_date', '2027-01-01'],
    ['birth_date', '1900-01-01'],
    ['password', 'doce letras.'],
    ['password', 'ñ'.repeat(36)],
  ])('takes the last %s that is good: %s', async (name, typed) => {
    answer(202, { challenge_id: CHALLENGE, message: 'm', trace_id: 't' });
    await expect(createAccount(null, form({ ...FILLED, [name]: typed }))).rejects.toThrow('REDIRECT');
  });

  it('keeps the sign-up for the encrypted page alone, where there is one', async () => {
    vi.stubEnv('LIBOX_ENV', 'sandbox');
    answer(202, { challenge_id: CHALLENGE, message: 'm', trace_id: 't' });
    await expect(createAccount(null, form(FILLED))).rejects.toThrow('REDIRECT');
    expect(jar.set).toHaveBeenCalledWith({ ...COOKIE, secure: true, value: CHALLENGE });
  });

  it('says what the service says, and holds nothing', async () => {
    refusal(429, 'ERR_AUTH_RATE_LIMITED');
    expect(await createAccount(null, form(FILLED))).toEqual({ message: 'Lo que dice el servicio.', problems: undefined });
    expect(jar.set).not.toHaveBeenCalled();
  });

  it('tells a minor next to the date', async () => {
    refusal(403, 'ERR_IDENTITY_UNDERAGE');
    expect((await createAccount(null, form(FILLED)))?.problems).toEqual({ birth_date: 'Lo que dice el servicio.' });
  });

  it.each(['ERR_LEGAL_NOT_EFFECTIVE', 'ERR_LEGAL_EVIDENCE_MISMATCH', 'ERR_LEGAL_ACCEPTANCE_REQUIRED'])('reads the documents again with %s', async (code) => {
    refusal(422, code);
    expect((await createAccount(null, form(FILLED)))?.message).toBe('Lo que dice el servicio.');
    expect(revalidatePath).toHaveBeenCalledWith('/crear-cuenta');
  });

  it('takes nobody out of Libox', async () => {
    answer(202, { challenge_id: CHALLENGE, message: 'm', trace_id: 't' });
    await expect(createAccount(null, form({ ...FILLED, volver: '//evil.example' }))).rejects.toThrow(
      new Error('REDIRECT /crear-cuenta/codigo?volver=%2Forganizadores'),
    );
  });

  it('does not exist outside the test environments', async () => {
    vi.stubEnv('LIBOX_ENV', '');
    for (const action of [createAccount, confirmEmail, sendAnotherCode]) await expect(action(null, form(FILLED))).rejects.toThrow('NOT_FOUND');
    for (const Page of [SignUpPage, ConfirmPage]) await expect(Page(asked({}))).rejects.toThrow('NOT_FOUND');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('confirming the email', () => {
  beforeEach(() => holding({ libox_signup: CHALLENGE }));

  it('sends the code of this sign-up, and then asks to sign in', async () => {
    answer(200, { status: 'VERIFIED', trace_id: 't' });
    await expect(confirmEmail(null, form({ ...MARK, volver: BACK, code: ' 123 456 ' }))).rejects.toThrow(
      new Error(`REDIRECT /ingresar?${VOLVER}&cuenta=confirmada`),
    );
    expect(sentTo('/auth/verify-contact')?.body).toEqual({ challenge_id: CHALLENGE, token: '123456' });
    expect(jar.delete).toHaveBeenCalledWith({ name: 'libox_signup', path: '/crear-cuenta' });
  });

  it.each(['', '12345', 'abcdef'])('does not send %j', async (code) => {
    expect(await confirmEmail(null, form({ ...MARK, code }))).toMatchObject({ problems: { code: 'Escribe los 6 números del código.' } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('says next to the code that it is not good', async () => {
    refusal(401, 'ERR_AUTH_INVALID_CREDENTIALS');
    expect(await confirmEmail(null, form({ ...MARK, code: '000000' }))).toEqual({
      message: 'Lo que dice el servicio.', problems: { code: 'Lo que dice el servicio.' },
    });
    expect(jar.delete).not.toHaveBeenCalled();
  });

  it('says what the service says of anything else', async () => {
    refusal(503, 'ERR_AUTH_UNAVAILABLE');
    expect(await confirmEmail(null, form({ ...MARK, code: '000000' }))).toEqual({ message: 'Lo que dice el servicio.' });
  });

  it('closes the session of whoever was in, for the new account to sign in', async () => {
    holding({ libox_signup: CHALLENGE, libox_access: 'a.b.c' });
    service({ '/auth/verify-contact': [200, { status: 'VERIFIED' }], '/auth/sessions/revoke': [200, {}] });
    await expect(confirmEmail(null, form({ ...MARK, code: '123456' }))).rejects.toThrow('cuenta=confirmada');
    expect(sentTo('/auth/sessions/revoke')?.headers.get('Authorization')).toBe('Bearer a.b.c');
    expect(jar.delete.mock.calls.flat().map((one) => one.name ?? one)).toEqual(['libox_signup', 'libox_access', 'libox_refresh']);
  });

  it('does nothing from a page that is for another sign-up', async () => {
    const message = 'Después de esta cuenta empezaste otra en este navegador. Recarga la página para confirmar la última.';
    for (const alta of [markOf('another'), undefined]) {
      expect(await confirmEmail(null, form({ alta, code: '123456' }))).toEqual({ message });
      expect(await sendAnotherCode(null, form({ alta }))).toEqual({ ok: false, message });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['', 'not-one'])('starts again in a browser that has no sign-up (%j)', async (held) => {
    holding({ libox_signup: held });
    for (const action of [confirmEmail, sendAnotherCode]) {
      await expect(action(null, form({ volver: BACK, code: '123456' }))).rejects.toThrow(
        new Error(`REDIRECT /crear-cuenta?${VOLVER}&cuenta=ninguna`),
      );
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('asking for another code', () => {
  beforeEach(() => holding({ libox_signup: CHALLENGE }));

  it('does not say whether there was somebody to send it to', async () => {
    answer(202, { message: 'm', trace_id: 't' });
    expect(await sendAnotherCode(null, form(MARK))).toEqual({
      ok: true, message: 'Si tu cuenta está por confirmar, te llegará otro código. Usa solo el último.',
    });
    expect(sentTo('/auth/resend-contact')?.body).toEqual({ challenge_id: CHALLENGE });
    expect(jar.set).toHaveBeenCalledExactlyOnceWith({ ...COOKIE, value: CHALLENGE }); // it lasts as long as the new code
  });

  it.each([[429, 'ERR_AUTH_RATE_LIMITED'], [503, 'ERR_AUTH_UNAVAILABLE']])('says what the service says with a %i', async (status, code) => {
    refusal(status, code);
    expect(await sendAnotherCode(null, form(MARK))).toEqual({ ok: false, message: 'Lo que dice el servicio.' });
    expect(jar.set).not.toHaveBeenCalled();
  });
});

describe('the pages of a sign-up', () => {
  const ROSA = { user_id: 'rosa', name: 'Rosa Quispe', role: 'Titular', staff: false, verified: true, trace_id: 't' };
  const htmlOf = async (page: Promise<React.ReactElement>) => renderToStaticMarkup(await page);

  it('asks for the age and the documents of the market', async () => {
    const rules = { ...TERMS, code: 'RULES', title: 'Reglas de participación', document_version_id: 'v9' };
    service({ '/auth/register/requirements': [200, { ...NEEDED, min_age_years: 21, documents: [...NEEDED.documents, rules] }] });
    const html = await htmlOf(SignUpPage(asked({ volver: BACK })));
    expect(html).toContain('Debes tener al menos 21 años.');
    expect(html).toContain('Acepto los términos de uso');
    expect(html).toContain('Acepto la política de privacidad');
    expect(html).toContain('Acepto: Reglas de participación');
    expect(html).toContain(`value="v2 ${HASH}"`);
    expect(html).toContain(`href="/ingresar?${VOLVER}"`);
  });

  it('warns that nothing real goes there', async () => {
    service({ '/auth/register/requirements': [200, NEEDED] });
    expect(await htmlOf(SignUpPage(asked({})))).toContain('termine en @libox.test');
  });

  it('has nothing for whoever is in', async () => {
    holding({ libox_access: 'a.b.c' });
    service({ '/auth/session': [200, ROSA], '/auth/register/requirements': [200, NEEDED] });
    await expect(SignUpPage(asked({ volver: BACK }))).rejects.toThrow(new Error(`REDIRECT ${BACK}`));
    await expect(SignUpPage(asked({ volver: '//evil.example' }))).rejects.toThrow(new Error('REDIRECT /organizadores'));
  });

  it('says why when nobody can sign up', async () => {
    service({ '/auth/register/requirements': [503, { error: { code: 'ERR_LEGAL_NO_EFFECTIVE_VERSION', message: 'Ahora no se puede.', trace_id: 't' } }] });
    const html = await htmlOf(SignUpPage(asked({})));
    expect(html).toContain('Ahora no se puede.');
    expect(html).not.toContain('<form');
  });

  it('asks for the code only after the form', async () => {
    await expect(ConfirmPage(asked({ volver: BACK }))).rejects.toThrow(new Error(`REDIRECT /crear-cuenta?${VOLVER}&cuenta=ninguna`));
    service({ '/auth/register/requirements': [200, NEEDED] });
    expect(await htmlOf(SignUpPage(asked({ cuenta: 'ninguna' })))).toContain('no hay ninguna cuenta por confirmar');
    expect(await htmlOf(SignUpPage(asked({})))).not.toContain('por confirmar');
  });

  it('tells everybody the same while the code arrives', async () => {
    holding({ libox_signup: CHALLENGE });
    service({ '/local/people': [200, PEOPLE] });
    const html = await htmlOf(ConfirmPage(asked({ volver: BACK })));
    expect(html).toContain('Si ya tenías cuenta');
    expect(html).toContain('revisa todos tus datos: alguno puede tener un error');
    expect(html).not.toContain('celular'); // its code may be telling already whether a phone has an account
    expect(html.split(`name="alta" value="${markOf(CHALLENGE)}"`)).toHaveLength(3); // in both forms
    expect(html).toContain(`href="/crear-cuenta?${VOLVER}"`);
    expect(html).toContain('Usar el código de ensayo');
    expect(html).not.toContain(CHALLENGE);
  });

  it('are reached from the one to sign in, which says when the email is confirmed', async () => {
    service({ '/local/people': [200, PEOPLE] });
    const html = await htmlOf(SignInPage(asked({ volver: BACK })));
    expect(html).toContain(`href="/crear-cuenta?${VOLVER}"`);
    expect(html).toContain('¿No llegaste a confirmar tu correo?');
    expect(html).not.toContain('Tu correo está confirmado');
    expect(await htmlOf(SignInPage(asked({ cuenta: 'confirmada' })))).toContain('Tu correo está confirmado. Ingresa con él.');
  });
});
