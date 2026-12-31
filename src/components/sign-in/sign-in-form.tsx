'use client';

import { useId, useRef } from 'react';
import { signIn, type SignInState } from '@/app/ingresar/actions';
import { controlClass, Field, Notice, SubmitButton } from '@/components/organizers/form-parts';
import { typedIn, useSentAction } from '@/components/organizers/sent-action';
import type { TestAccounts } from '@/lib/auth';
import { RETURN_FIELD } from '@/lib/sign-in';

const lostSignIn = (previous: SignInState, formData: FormData): NonNullable<SignInState> => ({
  message: 'Algo falló, y no pudimos confirmar tu ingreso. Escribe tu contraseña otra vez.',
  email: typedIn(formData, 'email'),
  turn: (previous?.turn ?? 0) + 1,
});

export function SignInForm({ back, accounts }: { back: string; accounts: TestAccounts | null }) {
  const id = useId();
  const [state, action] = useSentAction(signIn, lostSignIn);
  const email = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);

  function fill(address: string) {
    if (!email.current || !password.current || !accounts) return;
    email.current.value = address;
    password.current.value = accounts.password;
    // On a phone the list is below the form.
    password.current.focus();
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:gap-16">
      <div className="grid content-start gap-6">
        <h1 className="text-h1">Ingresa a Libox</h1>
        <form action={action} noValidate className="grid gap-5 rounded-lg bg-card p-5 shadow-decision sm:p-6">
          <input type="hidden" name={RETURN_FIELD} value={back} />
          <Field id={`${id}-email`} label="Correo">
            <input
              ref={email}
              id={`${id}-email`}
              name="email"
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              defaultValue={state?.email}
              className={controlClass}
            />
          </Field>
          <Field id={`${id}-password`} label="Contraseña">
            <input
              ref={password}
              id={`${id}-password`}
              name="password"
              type="password"
              autoComplete="current-password"
              className={controlClass}
            />
          </Field>
          {state && <Notice key={state.turn}>{state.message}</Notice>}
          <SubmitButton>Ingresar</SubmitButton>
        </form>
      </div>
      {accounts && <TestAccountList accounts={accounts} onUse={fill} />}
    </div>
  );
}

/** In local everybody is made up, and the password is the same for all. */
function TestAccountList({ accounts, onUse }: { accounts: TestAccounts; onUse: (email: string) => void }) {
  return (
    <section aria-labelledby="cuentas" className="grid content-start gap-4">
      <div className="grid gap-1">
        <h2 id="cuentas" className="text-h2">
          Cuentas de ensayo
        </h2>
        <p className="text-secondary-foreground">Elige una para rellenar el formulario. Solo existen en este entorno.</p>
      </div>
      <ul className="divide-y divide-border rounded-lg bg-card shadow-decision">
        {accounts.people.map(({ name, role, email, staff }) => (
          <li key={email} className="group">
            <button
              type="button"
              onClick={() => onUse(email)}
              className="grid min-h-14 w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-2 text-left transition-colors group-first:rounded-t-lg group-last:rounded-b-lg hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring active:bg-muted sm:px-6"
            >
              <span className="grid min-w-0">
                <span className="truncate font-medium">{name}</span>
                <span className="truncate text-caption text-secondary-foreground">{role}</span>
              </span>
              {staff && <span className="text-caption text-muted-foreground">Pide código</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
