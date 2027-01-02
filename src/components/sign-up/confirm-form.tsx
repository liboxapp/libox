'use client';

import { useRef } from 'react';
import { confirmEmail, sendAnotherCode, type ConfirmState, type ResendState } from '@/app/crear-cuenta/actions';
import Link from '@/components/link';
import { controlClass, Field, FormAnswer, Notice, SubmitButton, useControl, WithProblems } from '@/components/organizers/form-parts';
import { keepTyped, useSentAction } from '@/components/organizers/sent-action';
import { Button } from '@/components/ui/button';
import { RETURN_FIELD, signInPage } from '@/lib/sign-in';
import { MARK_FIELD, SIGN_UP_PATH } from '@/lib/sign-up';
import { cn } from '@/lib/utils';

const inText = 'rounded-sm font-medium text-primary underline underline-offset-4 hover:no-underline active:opacity-60';

const lostCode = (): NonNullable<ConfirmState> => ({
  message: 'Algo falló, y puede que tu correo ya esté confirmado. Intenta ingresar: si no puedes, pide otro código.',
});
const lostResend = (): NonNullable<ResendState> => ({ ok: false, message: 'Algo falló, y no sabemos si el código salió. Espera un minuto y pide otro.' });

export function ConfirmForm({ back, mark, testCode }: { back: string; mark: string; testCode: string | null }) {
  const [state, confirm, , turn] = useSentAction(confirmEmail, lostCode);
  const [resent, resend, , resendTurn] = useSentAction(sendAnotherCode, lostResend);
  const code = useRef<HTMLInputElement>(null);

  function fill() {
    if (!code.current || !testCode) return;
    code.current.value = testCode;
    code.current.focus();
  }

  return (
    <div className="grid max-w-[26rem] gap-6">
      <div className="grid gap-2">
        <h1 className="text-h1">Confirma tu correo</h1>
        <p className="text-secondary-foreground">Te enviamos un código de 6 números. Vence en 10 minutos.</p>
      </div>
      <form ref={keepTyped} action={confirm} noValidate className="grid gap-5 rounded-lg bg-card p-5 shadow-decision sm:p-6">
        <input type="hidden" name={RETURN_FIELD} value={back} />
        <input type="hidden" name={MARK_FIELD} value={mark} />
        <WithProblems problems={state?.problems} turn={turn}>
          <CodeField field={code} />
          {state && <FormAnswer>{state.message}</FormAnswer>}
        </WithProblems>
        <SubmitButton>Confirmar</SubmitButton>
      </form>
      {testCode && (
        <div className="grid gap-2">
          <p className="text-caption text-secondary-foreground">Esto es una prueba y no sale ningún correo: el código es siempre el mismo.</p>
          <Button variant="outline" onClick={fill}>
            Usar el código de ensayo
          </Button>
        </div>
      )}
      <section aria-labelledby="sin-codigo" className="grid gap-3">
        <div className="grid gap-1">
          <h2 id="sin-codigo" className="text-h3">
            ¿No te llega o no funciona?
          </h2>
          <p className="text-secondary-foreground">
            Mira el correo no deseado y usa solo el último código. Si sigue igual, puede que tu correo o tu celular tengan un
            error o ya sean de otra cuenta:{' '}
            <Link href={signInPage(back, SIGN_UP_PATH)} className={inText}>
              crea la cuenta otra vez
            </Link>{' '}
            con otros.
          </p>
        </div>
        {resent && (
          <Notice key={resendTurn} ok={resent.ok}>
            {resent.message}
          </Notice>
        )}
        <form action={resend}>
          <input type="hidden" name={RETURN_FIELD} value={back} />
          <input type="hidden" name={MARK_FIELD} value={mark} />
          <SubmitButton variant="outline" className="sm:w-full">
            Enviar otro código
          </SubmitButton>
        </form>
      </section>
      <p className="text-secondary-foreground">
        Si ya tenías cuenta,{' '}
        <Link href={signInPage(back)} className={inText}>
          ingresa
        </Link>
        .
      </p>
    </div>
  );
}

function CodeField({ field }: { field: React.Ref<HTMLInputElement> }) {
  const control = useControl('code');
  return (
    <Field id={control.id} name="code" label="Código">
      <input
        {...control}
        ref={field}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        className={cn(controlClass, 'tabular-nums')}
      />
    </Field>
  );
}
