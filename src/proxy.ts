import { NextResponse, type NextRequest } from 'next/server';
import { renewSession } from './lib/auth';
import { PATH_HEADER } from './lib/organizers/local';
import { ACCESS_COOKIE, cookiesOf, expiresSoon, REFRESH_COOKIE } from './lib/session';

export const config = { matcher: ['/organizadores/:path*', '/ingresar/:path*'] };

/**
 * Renews the session before the page is made, and tells the page which one it is. It lets everybody
 * through: each page and each action asks the service who it is.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { cookies, nextUrl } = request;
  const access = cookies.get(ACCESS_COOKIE)?.value;
  const refresh = cookies.get(REFRESH_COOKIE)?.value;
  const renewed = refresh && expiresSoon(access) ? await renewSession(refresh, access) : null;
  // Any other failure says nothing of the session: it is tried again with the next page.
  const isOver = renewed?.ok === false && renewed.status === 401;
  const fresh = renewed?.ok ? cookiesOf(renewed.data) : [];

  for (const { name, value } of fresh) cookies.set(name, value);
  if (isOver) cookies.delete([ACCESS_COOKIE, REFRESH_COOKIE]);
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, nextUrl.pathname + nextUrl.search);

  const response = NextResponse.next({ request: { headers } });
  for (const cookie of fresh) response.cookies.set(cookie);
  if (isOver) for (const name of [ACCESS_COOKIE, REFRESH_COOKIE]) response.cookies.delete(name);
  return response;
}
