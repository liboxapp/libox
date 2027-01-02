'use client';

import { useState, type ComponentProps } from 'react';
import { createAccount, type AccountState } from '@/app/crear-cuenta/actions';
import Link from '@/components/link';
import {
  controlClass, Field, FormAnswer, SubmitButton, Unwrapped, useControl, WithProblems,
} from '@/components/organizers/form-parts';
import { keepTyped, useSentAction } from '@/components/organizers/sent-action';
import { Checkbox } from '@/components/raffles/step-parts';
import { buttonVariants } from '@/components/ui/button';
import { RETURN_FIELD, signInPage } from '@/lib/sign-in';
import { acceptanceOf, PASSWORD_LIMITS, TEST_DOMAIN } from '@/lib/sign-up';
import type { LegalDocument } from '@/lib/sign-up-api';
import { cn } from '@/lib/utils';

const lostAccount = (): NonNullable<AccountState> => ({
  message: 'Algo falló, y puede que tu cuenta ya esté por confirmar. Vuelve a enviar el formulario: vale lo último que envíes.',
});

const ACCEPTED: Partial<Record<string, string>> = {
  TERMS_OF_USE: 'Acepto los términos de uso',
  PRIVACY_POLICY: 'Acepto la política de privacidad',
};

export function AccountForm({ back, minAge, documents, today }: { back: string; minAge: number; documents: LegalDocument[]; today: string }) {
  const [state, action, , turn] = useSentAction(createAccount, lostAccount);

  return (
    <div className="grid gap-6">
      <form ref={keepTyped} action={action} noValidate className="grid gap-5 rounded-lg bg-card p-5 shadow-decision sm:p-6">
        <input type="hidden" name={RETURN_FIELD} value={back} />
        <WithProblems problems={state?.problems} turn={turn}>
          <Typed
            name="email"
            label="Correo"
            hint={`Esto es una prueba: inventa uno que termine en ${TEST_DOMAIN}.`}
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
          />
          <PhoneField />
          <BirthDateField hint={`Debes tener al menos ${minAge} años.`} max={today} />
          <PasswordField />
          <div className="grid gap-1">
            {documents.map(({ code, title, document_version_id, evidence_hash }) => (
              <div key={document_version_id}>
                <input type="hidden" name="document" value={code} />
                <Checkbox name={acceptanceOf(code)} value={`${document_version_id} ${evidence_hash}`}>
                  {ACCEPTED[code] ?? `Acepto: ${title}`}
                </Checkbox>
              </div>
            ))}
          </div>
          {state && <FormAnswer>{state.message}</FormAnswer>}
        </WithProblems>
        <SubmitButton>Crear cuenta</SubmitButton>
      </form>
      <p className="text-secondary-foreground">
        ¿Ya tienes cuenta?{' '}
        <Link href={signInPage(back)} className={cn(buttonVariants({ variant: 'link' }), 'min-h-11 px-1')}>
          Ingresa
        </Link>
      </p>
    </div>
  );
}

function Typed({ name, label, hint, ...input }: { name: string; label: string; hint?: string } & ComponentProps<'input'>) {
  const control = useControl(name, hint);
  return (
    <Field id={control.id} name={name} label={label} hint={hint}>
      <input {...input} {...control} className={controlClass} />
    </Field>
  );
}

function PhoneField() {
  const hint = 'De Perú, con 9 números.';
  const control = useControl('phone', hint);
  return (
    <Field id={control.id} name="phone" label="Celular" hint={hint}>
      <div className="relative">
        <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground tabular-nums">
          +51
        </span>
        <input
          {...control}
          type="tel"
          autoComplete="tel"
          className={cn(controlClass, 'pl-[calc(--spacing(5)+2rem)] tabular-nums')}
        />
      </div>
    </Field>
  );
}

function BirthDateField({ hint, max }: { hint: string; max: string }) {
  const control = useControl('birth_date', hint);
  return (
    <Field id={control.id} name="birth_date" label="Fecha de nacimiento" hint={hint}>
      <Unwrapped>
        <input
          {...control}
          type="date"
          autoComplete="bday"
          min="1900-01-01"
          max={max}
          className={cn(controlClass, 'h-[2.75rem] sm:w-52')}
        />
      </Unwrapped>
    </Field>
  );
}

/** Nobody types it twice, so it can be seen. Its value is never in the state of React, which would copy it to the HTML. */
function PasswordField() {
  const hint = `${PASSWORD_LIMITS.minPasswordRunes} caracteres como mínimo.`;
  const control = useControl('password', hint);
  const [isShown, setShown] = useState(false);
  return (
    <Field id={control.id} name="password" label="Contraseña" hint={hint}>
      <div className="relative">
        <input
          {...control}
          type={isShown ? 'text' : 'password'}
          autoComplete="new-password"
          autoCapitalize="none"
          spellCheck={false}
          className={cn(controlClass, 'pr-24')}
        />
        <button
          type="button"
          aria-label={isShown ? 'Ocultar la contraseña' : 'Mostrar la contraseña'}
          onClick={() => setShown(!isShown)}
          className="absolute inset-y-0 right-0 min-w-11 cursor-pointer rounded-md px-3 text-caption font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          {isShown ? 'Ocultar' : 'Mostrar'}
        </button>
      </div>
    </Field>
  );
}
