/** Read on every request: the build runs without the variable. */
export function isLocal(): boolean {
  return process.env.LIBOX_ENV === 'local' && !process.env.VERCEL;
}
