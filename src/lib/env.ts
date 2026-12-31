/**
 * Read on every request: the build runs without the variable. Render and Vercel each set their own,
 * so a deploy that carries LIBOX_ENV by mistake is still not local.
 */
export function isLocal(): boolean {
  return process.env.LIBOX_ENV === 'local' && !process.env.RENDER && !process.env.VERCEL;
}

/**
 * The test environment on Render, which nobody reaches without passing a door with a password
 * (backend/internal/frontdoor). It asks from the same machine, so what is only for localhost works.
 */
export function isSandbox(): boolean {
  return process.env.LIBOX_ENV === 'sandbox';
}

/** Where the fictitious people can act. Their password is public. */
export function hasTestPeople(): boolean {
  return isLocal() || isSandbox();
}
