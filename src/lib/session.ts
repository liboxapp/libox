import { cookies } from 'next/headers';
import { isLocal } from './env';

/*
 * The session of the browser: two cookies that no script can read. The pages are made in the server,
 * which hands the token to the service. It never goes to a component, for it could end in the page.
 */

export const ACCESS_COOKIE = 'libox_access';
export const REFRESH_COOKIE = 'libox_refresh';

/** How long the provider renews a session, in seconds. Without activity it is over long before. */
const MAX_AGE = 30 * 24 * 60 * 60;
const RENEW_BEFORE_MS = 60_000;

export type Grant = { access_token: string; refresh_token: string };

export function cookiesOf({ access_token, refresh_token }: Grant) {
  const options = { httpOnly: true, sameSite: 'lax', path: '/', secure: !isLocal(), maxAge: MAX_AGE } as const;
  return [
    { name: ACCESS_COOKIE, value: access_token, ...options },
    { name: REFRESH_COOKIE, value: refresh_token, ...options },
  ];
}

/** Anybody can write a cookie, and what does not look like a token does not fit in a header. */
export const tokenIn = (value: string | undefined) => (value && /^[\w.-]+$/.test(value) ? value : undefined);

export async function accessToken(): Promise<string | undefined> {
  return tokenIn((await cookies()).get(ACCESS_COOKIE)?.value);
}

/** Only in an action: Next cannot write cookies while it makes a page. */
export async function saveSession(grant: Grant): Promise<void> {
  const jar = await cookies();
  for (const cookie of cookiesOf(grant)) jar.set(cookie);
}

export async function forgetSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
}

/** Only to know when to renew it. Whether it is good is for the service to say. */
export function expiresSoon(token: string | undefined): boolean {
  try {
    const { exp } = JSON.parse(Buffer.from(token!.split('.')[1], 'base64url').toString());
    return !(exp * 1000 - Date.now() > RENEW_BEFORE_MS);
  } catch {
    return true;
  }
}
