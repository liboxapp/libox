import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { endSession, signIn, submitCode } from '@/app/ingresar/actions';
import { currentPerson, actingPerson } from '@/lib/organizers/local';
import { expiresSoon } from '@/lib/session';
import { returnPath, SESSION_OVER, signInPage } from '@/lib/sign-in';
import { config, proxy } from '@/proxy';

const { jar, sent: headersSent } = vi.hoisted(() => ({
  jar: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
  sent: {} as Record<string, string>,
}));

vi.mock('next/headers', () => ({ cookies: async () => jar, headers: async () => new Headers(headersSent) }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));

const NOW = Date.parse('2026-12-30T15:00:00Z');
const tokenUntil = (seconds: number) =>
  `h.${Buffer.from(JSON.stringify({ exp: NOW / 1000 + seconds })).toString('base64url')}.s`;
const GOOD = tokenUntil(900);
const OLD = tokenUntil(59);
const GRANT = { access_token: 'new-access', refresh_token: 'new-refresh' };
const ROSA = { user_id: 'rosa', name: 'Rosa Quispe', role: 'Titular', staff: false, verified: true, trace_id: 't' };
const COOKIE = { httpOnly: true, sameSite: 'lax', path: '/', secure: false, maxAge: 30 * 24 * 60 * 60 };

const fetchMock = vi.fn<typeof fetch>();
const answer = (status: number, body: unknown) => fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
const refusal = (status: number, code: string) => answer(status, { error: { code, message: 'Lo que dice el servicio.', trace_id: 't' } });
const calls = () =>
  fetchMock.mock.calls.map(([url, init]) => ({
    path: String(url).replace('http://127.0.0.1:9999/api/v2', ''),
    bearer: new Headers(init?.headers).get('Authorization'),
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
  }));

const signedInWith = (access?: string, refresh?: string) =>
  jar.get.mockImplementation((name: string) => {
    const value = { libox_access: access, libox_refresh: refresh }[name];
    return value && { name, value };
  });

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.stubEnv('LIBOX_ENV', 'local');
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('LIBOX_API_URL', 'http://127.0.0.1:9999');
  vi.stubGlobal('fetch', fetchMock);
  headersSent.host = 'localhost:3000';
  headersSent['x-libox-path'] = '/organizadores/c1?sorteos=2';
  signedInWith(GOOD, 'refresh');
});

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('returnPath', () => {
  it.each([
    ['/organizadores', '/organizadores'],
    ['/organizadores/c1?sorteos=2', '/organizadores/c1?sorteos=2'],
    ['/sorteos/una-bici', '/sorteos/una-bici'],
  ])('goes back to %s', (value, path) => {
    expect(returnPath(value)).toBe(path);
  });

  it.each([
    '', 'organizadores', 'https://evil.example/', '//evil.example', '/\\evil.example', '\\\\evil.example', '/\t/evil.example',
    '/..//evil.example', '/.//evil.example', '/a/../..//evil.example', 'javascript:alert(1)', '/ingresar', '/ingresar/codigo?volver=/x', 'http://[',
  ])('does not leave Libox, nor turn around, with %j', (value) => {
    expect(returnPath(value)).toBe('/organizadores');
  });
});

describe('expiresSoon', () => {
  it('is told a minute before', () => {
    expect(expiresSoon(tokenUntil(61))).toBe(false);
    expect(expiresSoon(tokenUntil(60))).toBe(true);
  });

  it.each([undefined, '', 'a.b.c', `h.${Buffer.from('{}').toString('base64url')}.s`])('takes %j for one that is over', (token) => {
    expect(expiresSoon(token)).toBe(true);
  });
});

describe('the proxy', () => {
  const visit = (cookies: Record<string, string>, path = '/organizadores/c1?sorteos=2', headers: Record<string, string> = {}) =>
    proxy(
      new NextRequest(`http://localhost:3000${path}`, {
        headers: { cookie: Object.entries(cookies).map(([name, value]) => `${name}=${value}`).join('; '), ...headers },
      }),
    );
  /** What the page will read, which is not what the browser sent. */
  const passedOn = (response: Response, name: string) => response.headers.get(`x-middleware-request-${name}`);

  it('leaves a token that is good alone, and says which page it is', async () => {
    const response = await visit({ libox_access: GOOD, libox_refresh: 'refresh' }, undefined, { 'x-libox-path': '/somewhere/else' });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(passedOn(response, 'x-libox-path')).toBe('/organizadores/c1?sorteos=2');
  });

  it('renews one that is ending, for the page and for the browser', async () => {
    answer(200, GRANT);

    const response = await visit({ libox_access: OLD, libox_refresh: 'refresh', other: '1' });

    expect(calls()).toEqual([{ path: '/auth/refresh', bearer: `Bearer ${OLD}`, body: { refresh_token: 'refresh' } }]);
    expect(passedOn(response, 'cookie')).toBe('libox_access=new-access; libox_refresh=new-refresh; other=1');
    expect(response.headers.getSetCookie()).toEqual([
      expect.stringMatching(/^libox_access=new-access; Path=\/; .*HttpOnly; SameSite=lax$/),
      expect.stringMatching(/^libox_refresh=new-refresh; Path=\/; .*HttpOnly; SameSite=lax$/),
    ]);
  });

  it('renews with what is left when the short token is gone', async () => {
    answer(200, GRANT);
    const response = await visit({ libox_refresh: 'refresh' });
    expect(calls()).toEqual([{ path: '/auth/refresh', bearer: null, body: { refresh_token: 'refresh' } }]);
    expect(passedOn(response, 'cookie')).toBe('libox_refresh=new-refresh; libox_access=new-access');
  });

  it('marks the cookies as secure outside the local environment', async () => {
    vi.stubEnv('LIBOX_ENV', 'staging');
    answer(200, GRANT);

    const response = await visit({ libox_refresh: 'refresh' });

    expect(response.headers.getSetCookie()).toEqual([expect.stringContaining('Secure'), expect.stringContaining('Secure')]);
  });

  it('forgets a session that is over', async () => {
    refusal(401, 'ERR_AUTH_TOKEN_EXPIRED');

    const response = await visit({ libox_access: OLD, libox_refresh: 'refresh', other: '1' });

    expect(passedOn(response, 'cookie')).toBe('other=1');
    expect(response.headers.getSetCookie()).toEqual([
      expect.stringMatching(/^libox_access=; .*Expires=Thu, 01 Jan 1970/),
      expect.stringMatching(/^libox_refresh=; .*Expires=Thu, 01 Jan 1970/),
    ]);
  });

  it.each([429, 503])('keeps the session when the service answers %s, which says nothing of it', async (status) => {
    refusal(status, 'ERR_AUTH_UNAVAILABLE');

    const response = await visit({ libox_access: OLD, libox_refresh: 'refresh' });

    expect(response.headers.get('set-cookie')).toBeNull();
    expect(passedOn(response, 'cookie')).toBe(`libox_access=${OLD}; libox_refresh=refresh`);
  });

  it('has nothing to renew for whoever has not signed in', async () => {
    await visit({});
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('covers every private page and the ones to sign in', () => {
    expect(config.matcher).toEqual(['/organizadores/:path*', '/ingresar/:path*']);
  });
});

describe('who acts', () => {
  it('is who the service says, asked with the token of the cookie', async () => {
    answer(200, ROSA);

    expect(await currentPerson()).toEqual({
      ok: true,
      data: { person: { id: 'rosa', name: 'Rosa Quispe', role: 'Titular', staff: false, verified: true } },
    });
    expect(calls()).toEqual([{ path: '/auth/session', bearer: `Bearer ${GOOD}`, body: undefined }]);
  });

  it('is asked to sign in without a session, and brought back afterwards', async () => {
    signedInWith();
    await expect(currentPerson()).rejects.toThrow('REDIRECT /ingresar?volver=%2Forganizadores%2Fc1%3Fsorteos%3D2');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is asked to sign in when the session is over', async () => {
    refusal(401, 'ERR_AUTH_TOKEN_EXPIRED');
    await expect(currentPerson()).rejects.toThrow('REDIRECT /ingresar?volver=');
  });

  it('is asked for the code when that is what is missing', async () => {
    refusal(401, 'ERR_AUTH_MFA_REQUIRED');
    await expect(currentPerson()).rejects.toThrow('REDIRECT /ingresar/codigo?volver=');
  });

  it('is not known when the service does not answer, and nobody is sent out for that', async () => {
    fetchMock.mockRejectedValueOnce(new Error('down'));
    expect(await currentPerson()).toMatchObject({ ok: false, code: 'ERR_UNREACHABLE' });
  });

  it('keeps the form of a session that is over where it is', async () => {
    refusal(401, 'ERR_AUTH_TOKEN_EXPIRED');
    expect(await actingPerson(form({ actor: 'rosa' }))).toEqual({ ok: false, message: SESSION_OVER });
  });

  it('refuses the form of a tab that shows somebody else', async () => {
    answer(200, ROSA);
    expect(await actingPerson(form({ actor: 'carmen' }))).toMatchObject({ ok: false, message: expect.stringContaining('ahora actúa Rosa Quispe') });
  });
});

describe('signing in', () => {
  const typed = form({ email: 'rosa@libox.test', password: 'secret', volver: '/organizadores/c1' });

  it('keeps the session where no script can read it, and goes back', async () => {
    answer(200, GRANT);

    await expect(signIn(null, typed)).rejects.toThrow('REDIRECT /organizadores/c1');

    expect(calls()).toEqual([{ path: '/auth/login', bearer: null, body: { email: 'rosa@libox.test', password: 'secret' } }]);
    expect(jar.set.mock.calls).toEqual([
      [{ name: 'libox_access', value: 'new-access', ...COOKIE }],
      [{ name: 'libox_refresh', value: 'new-refresh', ...COOKIE }],
    ]);
  });

  it('says the same whichever is wrong, and gives back the email but not the password', async () => {
    refusal(401, 'ERR_AUTH_INVALID_CREDENTIALS');
    const state = await signIn(null, typed);
    expect(state).toEqual({ message: 'El correo o la contraseña no son correctos.', email: 'rosa@libox.test' });
    expect(jar.set).not.toHaveBeenCalled();
  });

  it('says what the service says of anything else', async () => {
    refusal(429, 'ERR_AUTH_RATE_LIMITED');
    expect(await signIn(null, typed)).toMatchObject({ message: 'Lo que dice el servicio.' });
  });
});

describe('the code', () => {
  const FACTORS = { items: [{ factor_id: 'f0', status: 'UNVERIFIED' }, { factor_id: 'f1', status: 'VERIFIED' }], trace_id: 't' };
  const typed = form({ code: ' 123 456 ', volver: '/organizadores/revision' });

  it('goes with the factor of the account, and changes the session', async () => {
    answer(200, FACTORS);
    answer(200, GRANT);

    await expect(submitCode(null, typed)).rejects.toThrow('REDIRECT /organizadores/revision');

    expect(calls()).toEqual([
      { path: '/auth/mfa/factors', bearer: `Bearer ${GOOD}`, body: undefined },
      { path: '/auth/mfa/challenge', bearer: `Bearer ${GOOD}`, body: { factor_id: 'f1', code: '123456' } },
    ]);
    expect(jar.set).toHaveBeenCalledTimes(2);
  });

  it('says that it is wrong, or late', async () => {
    answer(200, FACTORS);
    refusal(401, 'ERR_AUTH_INVALID_CREDENTIALS');
    expect(await submitCode(null, typed)).toEqual({ message: 'El código no es correcto o ya venció. Escribe el que ves ahora.' });
  });

  it('says that the account has no second step to give one', async () => {
    answer(200, { items: [], trace_id: 't' });
    expect(await submitCode(null, typed)).toMatchObject({ message: expect.stringContaining('todavía no tiene un segundo paso') });
  });

  it('starts again when the session is over meanwhile', async () => {
    refusal(401, 'ERR_AUTH_TOKEN_EXPIRED');
    await expect(submitCode(null, typed)).rejects.toThrow('REDIRECT /ingresar?volver=%2Forganizadores%2Frevision');
  });
});

describe('signing out', () => {
  const forgotten = () => expect(jar.delete.mock.calls).toEqual([['libox_access'], ['libox_refresh']]);

  it('closes the session in the service and forgets it here', async () => {
    answer(200, { scope: 'CURRENT', status: 'REVOKED', trace_id: 't' });

    await expect(endSession(form({}))).rejects.toThrow('REDIRECT /ingresar');

    expect(calls()).toEqual([{ path: '/auth/sessions/revoke', bearer: `Bearer ${GOOD}`, body: { scope: 'CURRENT' } }]);
    forgotten();
  });

  it('forgets it here although the service does not answer', async () => {
    fetchMock.mockRejectedValueOnce(new Error('down'));
    await expect(endSession(form({}))).rejects.toThrow('REDIRECT /ingresar');
    forgotten();
  });

  it('comes back to the page with another account', async () => {
    answer(200, {});
    await expect(endSession(form({ volver: '/organizadores/sorteos/r1' }))).rejects.toThrow(`REDIRECT ${signInPage('/organizadores/sorteos/r1')}`);
  });
});

describe('a form that somebody else filled', () => {
  const typed = form({ volver: '//evil.example/x' });

  it.each<[string, () => Promise<unknown>, unknown[], string]>([
    ['signIn', () => signIn(null, typed), [GRANT], '/organizadores'],
    ['submitCode', () => submitCode(null, typed), [{ items: [{ factor_id: 'f1', status: 'VERIFIED' }] }, GRANT], '/organizadores'],
    ['endSession', () => endSession(typed), [{}], signInPage('/organizadores')],
  ])('%s takes nobody out of Libox', async (_name, act, answers, path) => {
    for (const body of answers) answer(200, body);
    await expect(act()).rejects.toThrow(new Error(`REDIRECT ${path}`));
  });
});

describe('outside the local environment', () => {
  it.each([
    ['signIn', () => signIn(null, form({}))],
    ['submitCode', () => submitCode(null, form({}))],
    ['endSession', () => endSession(form({}))],
    ['currentPerson', () => currentPerson()],
  ])('%s does nothing', async (_name, act) => {
    vi.stubEnv('LIBOX_ENV', 'production');
    await expect(act()).rejects.toThrow('NOT_FOUND');
    vi.stubEnv('LIBOX_ENV', 'local');
    headersSent.host = 'evil.example:3000';
    await expect(act()).rejects.toThrow('NOT_FOUND');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(jar.set).not.toHaveBeenCalled();
  });
});
