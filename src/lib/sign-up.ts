import { found } from './organizers/problems';
import { limaToday } from './organizers/raffle-draft';

/* What is asked to create an account, and what is wrong with what was typed. The service checks it again. */

export const SIGN_UP_PATH = '/crear-cuenta';
export const CONFIRM_PATH = `${SIGN_UP_PATH}/codigo`;

/** In the address of the page to sign in, once the email is confirmed. */
export const ACCOUNT_FIELD = 'cuenta';
export const CONFIRMED = 'confirmada';
/** And in the one to sign up, for whoever comes from the page of the code and has nothing to confirm. */
export const NONE_PENDING = 'ninguna';
/** Which sign-up the page of the code is for: another tab may have started one since. */
export const MARK_FIELD = 'alta';

/** The ones of the service. A test compares them. */
export const PASSWORD_LIMITS = { minPasswordRunes: 12, maxPasswordBytes: 72 };
export const EMAIL_MAX_BYTES = 254;
export const EMAIL_FORM = /^[a-z0-9.!#$%&'*+/=?^_{|}~-]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
/** All that the service takes for now, so that nobody leaves a real one: these pages are only in the test environments. */
export const TEST_DOMAIN = '@libox.test';

const FIRST_BIRTH_DATE = '1900-01-01';

/** The name of the box that accepts a document. What it sends is the version that was on the screen, and its hash. */
export const acceptanceOf = (code: string) => `accept:${code}`;

/** As the service wants it, or null. The form says already that it is from Peru. */
export function phoneOf(typed: string): string | null {
  const [, number] = /^(?:\+?51)?(9\d{8})$/.exec(typed.replace(/[\s().-]/g, '')) ?? [];
  return number ? `+51${number}` : null;
}

function emailProblem(typed: string): string | undefined {
  const email = typed.toLowerCase();
  if (!email) return 'Escribe tu correo.';
  if (/\p{Letter}/u.test(email.replace(/[a-z]/g, ''))) return 'Escribe el correo sin tildes ni eñes.';
  if (!EMAIL_FORM.test(email) || email.length > EMAIL_MAX_BYTES) return 'Escribe un correo válido, como nombre@correo.com.';
  return email.endsWith(TEST_DOMAIN) ? undefined : `Aquí solo valen correos inventados que terminen en ${TEST_DOMAIN}.`;
}

function phoneProblem(phone: string): string | undefined {
  if (!phone.trim()) return 'Escribe tu celular.';
  return phoneOf(phone) ? undefined : 'Escribe los 9 números de tu celular, que empiezan por 9.';
}

/** Whether they are of age is for the service to say: each market has its own. */
function birthDateProblem(birthDate: string, now: Date): string | undefined {
  if (!birthDate) return 'Escribe tu fecha de nacimiento.';
  if (birthDate > limaToday(now)) return 'Revisa la fecha: todavía no llega.';
  return birthDate < FIRST_BIRTH_DATE ? 'Revisa el año de tu nacimiento.' : undefined;
}

function passwordProblem(password: string): string | undefined {
  const { minPasswordRunes, maxPasswordBytes } = PASSWORD_LIMITS;
  if (!password) return 'Escribe una contraseña.';
  if ([...password].length < minPasswordRunes) return `Usa ${minPasswordRunes} caracteres como mínimo.`;
  const isLong = new TextEncoder().encode(password).length > maxPasswordBytes;
  return isLong ? `Acorta la contraseña: admite ${maxPasswordBytes} caracteres, y menos si lleva tildes o emojis.` : undefined;
}

export function accountProblems(
  typed: { email: string; phone: string; birthDate: string; password: string },
  documents: { code: string; accepted: string }[],
  now: Date,
) {
  return found({
    email: emailProblem(typed.email),
    phone: phoneProblem(typed.phone),
    birth_date: birthDateProblem(typed.birthDate, now),
    password: passwordProblem(typed.password),
    ...Object.fromEntries(
      documents.map(({ code, accepted }) => [acceptanceOf(code), accepted ? undefined : 'Para crear tu cuenta tienes que aceptar este documento.']),
    ),
  });
}

export const codeProblems = (code: string) => found({ code: /^\d{6}$/.test(code) ? undefined : 'Escribe los 6 números del código.' });
