import { NextResponse, type NextRequest } from 'next/server';
import { PUBLIC_TIMEOUT_MS, renewSession } from './lib/auth';
import { PATH_HEADER, RENEWAL_HEADER, SECTION_PATH } from './lib/organizers/local';
import { ACCESS_COOKIE, cookiesOf, expiresSoon, REFRESH_COOKIE, tokenIn } from './lib/session';
import { CODE_PATH, SIGN_IN_PATH } from './lib/sign-in';
import { SIGN_UP_PATH } from './lib/sign-up';

/*
 * The public pages say who is signed in. What the browser reads ahead of their links does not, and each
 * one would renew the session. Next.js reads this without running it: it takes no variables.
 */
export const config = {
  matcher: [
    '/organizadores/:path*',
    '/ingresar/:path*',
    '/crear-cuenta/:path*',
    { source: '/', missing: [{ type: 'header', key: 'next-router-prefetch' }] },
    { source: '/sorteos/:path*', missing: [{ type: 'header', key: 'next-router-prefetch' }] },
  ],
};

/**
 * Renews the session before the page is made, and tells the page which one it is. It lets everybody
 * through: each page and each action asks the service who it is.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { cookies, nextUrl } = request;
  const access = tokenIn(cookies.get(ACCESS_COOKIE)?.value);
  const refresh = cookies.get(REFRESH_COOKIE)?.value;
  const isPublic = ![SECTION_PATH, SIGN_IN_PATH, SIGN_UP_PATH].some((path) => `${nextUrl.pathname}/`.startsWith(`${path}/`));
  const renewed = refresh && expiresSoon(access) ? await renewSession(refresh, access, isPublic ? PUBLIC_TIMEOUT_MS : undefined) : null;
  // Any other failure says nothing of the session: it is tried again with the next page.
  const isOver = renewed?.ok === false && renewed.status === 401;
  const fresh = renewed?.ok ? cookiesOf(renewed.data) : [];

  for (const { name, value } of fresh) cookies.set(name, value);
  if (isOver) cookies.delete([ACCESS_COOKIE, REFRESH_COOKIE]);
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, nextUrl.pathname + nextUrl.search);
  if (renewed?.ok === false && !isOver) headers.set(RENEWAL_HEADER, 'failed');
  else headers.delete(RENEWAL_HEADER);

  const response = NextResponse.next({ request: { headers } });
  // Next makes the page again when an action comes with cookies to write, and what was typed would go
  // with it. The browser keeps the token before this one, which the provider still takes. It would not
  // take the one before that, and sending the code changes the token once more.
  if (headers.has('next-action') && nextUrl.pathname !== CODE_PATH) return response;
  for (const cookie of fresh) response.cookies.set(cookie);
  if (isOver) for (const name of [ACCESS_COOKIE, REFRESH_COOKIE]) response.cookies.delete(name);
  return response;
}
