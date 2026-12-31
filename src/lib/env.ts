/**
 * Read on every request: the build runs without the variable. Render and Vercel each set their own,
 * so a deploy that carries LIBOX_ENV by mistake is still not local.
 */
export function isLocal(): boolean {
  return process.env.LIBOX_ENV === 'local' && !process.env.RENDER && !process.env.VERCEL;
}
