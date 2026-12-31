'use client';

import { useId, useRef } from 'react';
import { endSession, submitCode, type CodeState } from '@/app/ingresar/actions';
import { controlClass, Field, Notice, SubmitButton } from '@/components/organizers/form-parts';
import { useSentAction } from '@/components/organizers/sent-action';
import { Button } from '@/components/ui/button';
import { RETURN_FIELD } from '@/lib/sign-in';
import { cn } from '@/lib/utils';

const lostCode = (previous: CodeState): NonNullable<CodeState> => ({
  message: 'Algo falló, y no pudimos confirmar el código. Escríbelo otra vez.',
  turn: (previous?.turn ?? 0) + 1,
});

export function CodeForm({ back, testCode }: { back: string; testCode: string | null }) {
  const id = useId();
  const [state, action] = useSentAction(submitCode, lostCode);
  const code = useRef<HTMLInputElement>(null);

  function fill() {
    if (!code.current || !testCode) return;
    code.current.value = testCode;
    code.current.focus();
  }

  return (
    <div className="grid max-w-[26rem] gap-6">
      <div className="grid gap-2">
        <h1 className="text-h1">Escribe tu código</h1>
        <p className="text-secondary-foreground">
          Las cuentas del personal piden, además de la contraseña, el código de seis cifras de su aplicación de autenticación.
        </p>
      </div>
      <form action={action} noValidate className="grid gap-5 rounded-lg bg-card p-5 shadow-decision sm:p-6">
        <input type="hidden" name={RETURN_FIELD} value={back} />
        <Field id={id} label="Código">
          <input
            ref={code}
            id={id}
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            className={cn(controlClass, 'tabular-nums')}
          />
        </Field>
        {state && <Notice key={state.turn}>{state.message}</Notice>}
        <SubmitButton>Confirmar</SubmitButton>
      </form>
      <div className="grid gap-3">
        {testCode && (
          <Button variant="outline" onClick={fill}>
            Usar el código de ensayo
          </Button>
        )}
        <form action={endSession}>
          <input type="hidden" name={RETURN_FIELD} value={back} />
          <SubmitButton variant="outline" className="sm:w-full">
            Entrar con otra cuenta
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}
