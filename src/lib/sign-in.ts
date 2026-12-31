/* Where to sign in and where to go back to. The browser reads this too. */

export const SIGN_IN_PATH = '/ingresar';
export const CODE_PATH = `${SIGN_IN_PATH}/codigo`;

/** The page to go back to, in the address and in the form. */
export const RETURN_FIELD = 'volver';

const HOME = '/organizadores';

/** Written in a form of a page that is still open, where what was typed is kept. */
export const SESSION_OVER =
  'Tu sesión venció y este envío no se hizo. Lo que escribiste sigue aquí: ingresa en otra pestaña y vuelve a enviarlo.';

/** The provider does not answer, or the service does not: whether the session is over cannot be told. */
export const ACCESS_UNKNOWN = 'No podemos comprobar tu acceso ahora mismo. Vuelve a intentarlo en un momento.';

export function signInPage(back: string, path = SIGN_IN_PATH): string {
  return `${path}?${RETURN_FIELD}=${encodeURIComponent(back)}`;
}

/**
 * Whoever sends a link chooses where it goes back to, so only a page of Libox will do. What counts is
 * the address that comes out: a browser reads `/\` as `//`, and `/..//` turns into it.
 */
export function returnPath(value: string): string {
  const here = 'http://libox.invalid';
  if (!value.startsWith('/') || !URL.canParse(value, here)) return HOME;
  const { origin, pathname, search } = new URL(value, here);
  const isOutside = origin !== here || pathname.startsWith('//');
  const isSignIn = pathname === SIGN_IN_PATH || pathname.startsWith(`${SIGN_IN_PATH}/`);
  return isOutside || isSignIn ? HOME : pathname + search;
}
