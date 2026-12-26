'use client';

import { useActionState, useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { registerIdentityResult, signUp } from '@/app/organizadores/actions';
import { cn } from '@/lib/utils';
import { controlClass, Field, Notice, SubmitButton } from './form-parts';

const formClass = 'grid gap-5 rounded-lg bg-card p-5 shadow-(--shadow-card) sm:p-6';

export function IdentityForm() {
  const id = useId();
  const [state, action] = useActionState(registerIdentityResult, null);
  return (
    <form action={action} className={formClass}>
      <Field
        id={id}
        label="Resultado de la verificación"
        hint="Aquí no hay un proveedor de identidad: tú eliges el resultado."
      >
        <div className="relative">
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
        </div>
      </Field>
      {state && <Notice>{state.message}</Notice>}
      <SubmitButton>Registrar verificación</SubmitButton>
    </form>
  );
}

export function SignUpForm() {
  const id = useId();
  const [state, action] = useActionState(signUp, null);
  return (
    <form action={action} className={formClass}>
      <Field id={id} label="Nombre comercial" hint="Es el nombre con el que se conocerá al organizador.">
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
