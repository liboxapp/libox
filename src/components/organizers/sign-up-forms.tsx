'use client';

import { useActionState, useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { registerIdentityResult, signUp, type IdentityState } from '@/app/organizadores/actions';
import { cn } from '@/lib/utils';
import { controlClass, Field, Notice, SubmitButton, Unwrapped } from './form-parts';
import { ShownActorField } from './shown-actor';

const formClass = 'grid gap-5 rounded-lg bg-card p-5 shadow-decision sm:p-6';

/** It stays mounted from one form to the next, so the answer to the first is seen in the second. */
export function SignUpSteps({ verified }: { verified: boolean }) {
  const [identity, registerIdentity] = useActionState(registerIdentityResult, null);
  return verified ? (
    <SignUpForm identity={identity} />
  ) : (
    <IdentityForm state={identity} action={registerIdentity} />
  );
}

export function IdentityForm({ state, action }: { state: IdentityState; action: (formData: FormData) => void }) {
  const id = useId();
  return (
    <form action={action} className={formClass}>
      <ShownActorField />
      <Field
        id={id}
        label="Resultado de la verificación"
        hint="Aquí no hay un proveedor de identidad: tú eliges el resultado."
      >
        <Unwrapped>
          <select
            id={id}
            name="result"
            defaultValue=""
            aria-describedby={`${id}-hint`}
            className={cn(controlClass, 'appearance-none pr-10')}
          >
            <option value="">Elige un resultado</option>
            <option value="PASS">Pasa</option>
            <option value="FAIL">No pasa</option>
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
        </Unwrapped>
      </Field>
      {state && !state.ok && <Notice>{state.message}</Notice>}
      <SubmitButton>Registrar verificación</SubmitButton>
    </form>
  );
}

function SignUpForm({ identity }: { identity: IdentityState }) {
  const id = useId();
  const [state, action] = useActionState(signUp, null);
  return (
    <form action={action} className={formClass}>
      <ShownActorField />
      {identity?.ok && <Notice ok>{identity.message}</Notice>}
      <Field id={id} label="Nombre comercial" hint="Lo verá todo el mundo junto a los sorteos del organizador.">
        <input
          id={id}
          name="display_name"
          type="text"
          autoComplete="organization"
          defaultValue={state?.displayName}
          aria-describedby={`${id}-hint`}
          className={controlClass}
        />
      </Field>
      {state && <Notice>{state.message}</Notice>}
      <SubmitButton>Dar de alta</SubmitButton>
    </form>
  );
}
