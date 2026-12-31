'use client';

import { useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { registerIdentityResult, signUp, type IdentityState, type SignUpState } from '@/app/organizadores/actions';
import { cn } from '@/lib/utils';
import { controlClass, Field, Notice, SubmitButton, Unwrapped } from './form-parts';
import { typedIn, useSentAction } from './sent-action';
import { ShownActorField } from './shown-actor';

const formClass = 'grid gap-5 rounded-lg bg-card p-5 shadow-decision sm:p-6';

const lostIdentity = (_previous: IdentityState, formData: FormData): NonNullable<IdentityState> => ({
  ok: false,
  message: 'Algo falló, y no sabemos si la verificación se registró. Vuelve a enviarla.',
  result: typedIn(formData, 'result'),
});

/** `verified`: as the page read it, which may be after the answer was lost. */
export function useIdentity(verified: boolean) {
  const [state, action, , turn] = useSentAction(registerIdentityResult, lostIdentity);
  const isKnown = verified && state?.result !== undefined;
  return [isKnown ? { ok: true, message: 'Tu identidad quedó verificada.' } : state, action, turn] as const;
}

const lostSignUp = (_previous: SignUpState, formData: FormData): NonNullable<SignUpState> => ({
  message: 'Algo falló, y puede que el organizador ya exista. Vuelve a enviarlo: no se creará otro.',
  displayName: typedIn(formData, 'display_name'),
});

/** It stays mounted from one form to the next, so the answer to the first is seen in the second. */
export function SignUpSteps({ verified }: { verified: boolean }) {
  const [identity, registerIdentity, turn] = useIdentity(verified);
  return verified ? (
    <SignUpForm identity={identity} />
  ) : (
    <IdentityForm state={identity} action={registerIdentity} turn={turn} />
  );
}

export function IdentityForm({
  state,
  action,
  turn,
}: {
  state: IdentityState;
  action: (formData: FormData) => void;
  turn: number;
}) {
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
            // React resets the form after sending it, and a select would go back to its first default.
            key={state?.result}
            defaultValue={state?.result ?? ''}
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
      {state && !state.ok && <Notice key={turn}>{state.message}</Notice>}
      <SubmitButton>Registrar verificación</SubmitButton>
    </form>
  );
}

function SignUpForm({ identity }: { identity: IdentityState }) {
  const id = useId();
  const [state, action, , turn] = useSentAction(signUp, lostSignUp);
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
      {state && <Notice key={turn}>{state.message}</Notice>}
      <SubmitButton>Dar de alta</SubmitButton>
    </form>
  );
}
