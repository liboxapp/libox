'use client';

import { useActionState, useId, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { takeStep } from '@/app/organizadores/actions';
import type { Organizer } from '@/lib/organizers/api';
import { dateLabel, organizerPath, type PathStep, type StepId } from '@/lib/organizers/copy';
import { cn } from '@/lib/utils';
import { controlClass, Field, Notice, SubmitButton } from './form-parts';
import { ShownActorField } from './shown-actor';

const STATE_TEXT: Record<PathStep['state'], string> = {
  done: 'Hecho',
  current: 'En curso',
  todo: 'Por hacer',
};

/**
 * The path to «Activo», with each action inside the step it completes. It stays mounted whatever
 * the state is, so the answer to an action is still there when its form is gone.
 */
export function OrganizerSteps({
  organizer,
  defaultExpiry,
  earliestExpiry,
}: {
  organizer: Organizer;
  defaultExpiry: string;
  earliestExpiry: string;
}) {
  const [answer, action, pending] = useActionState(takeStep, null);
  const { status, kyb_status: kybStatus } = organizer;
  const isPending = status === 'PENDING_KYB';
  const path = organizerPath(status, kybStatus);

  const notice = (step: StepId) =>
    answer?.step === step ? <Notice ok={answer.ok}>{answer.message}</Notice> : null;

  const hidden = (step: StepId) => (
    <>
      <ShownActorField />
      <input type="hidden" name="step" value={step} />
      <input type="hidden" name="organizer" value={organizer.client_id} />
    </>
  );

  /** A step without a form still shows the answer to the action that completed it. */
  const content: Record<StepId, ReactNode> = {
    signup: null,
    submit:
      isPending && kybStatus === null ? (
        <StepForm action={action} hint="Preséntalo para que se pueda revisar.">
          {hidden('submit')}
          {notice('submit')}
          <SubmitButton blocked={pending}>Presentar expediente</SubmitButton>
        </StepForm>
      ) : (
        notice('submit')
      ),
    approve:
      isPending && kybStatus === 'PENDING' ? (
        <StepForm action={action} name="Aprobar expediente" hint="Revisa el expediente antes de aprobarlo.">
          {hidden('approve')}
          <ReasonField defaultValue={answer?.typed.approve?.reason} />
          <ExpiryField
            defaultValue={answer?.typed.approve?.expiresOn ?? defaultExpiry}
            earliest={earliestExpiry}
          />
          {notice('approve')}
          <SubmitButton blocked={pending}>Aprobar expediente</SubmitButton>
        </StepForm>
      ) : (
        notice('approve')
      ),
    activate:
      isPending && kybStatus !== null ? (
        <StepForm
          action={action}
          name="Activar organizador"
          hint="Para activarlo hace falta un expediente aprobado y vigente."
        >
          {hidden('activate')}
          <ReasonField defaultValue={answer?.typed.activate?.reason} />
          {notice('activate')}
          <SubmitButton blocked={pending} variant={kybStatus === 'APPROVED' ? 'default' : 'outline'}>
            Activar organizador
          </SubmitButton>
        </StepForm>
      ) : (
        notice('activate')
      ),
  };

  return (
    <ol aria-label="Camino hasta «Activo»">
      {path.map((step, index) => (
        <li
          key={step.id}
          aria-current={step.state === 'current' ? 'step' : undefined}
          className="group grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4"
        >
          <div className="flex flex-col items-center">
            <span
              aria-hidden="true"
              className={cn(
                'grid size-8 shrink-0 place-items-center rounded-full border-2 text-sm font-semibold tabular-nums',
                step.state === 'done' && 'border-primary bg-primary text-primary-foreground',
                step.state === 'current' && 'border-primary bg-card text-primary',
                step.state === 'todo' && 'border-border bg-card text-muted-foreground',
              )}
            >
              {step.state === 'done' ? <Check className="size-4" strokeWidth={3} /> : index + 1}
            </span>
            <span
              aria-hidden="true"
              className={cn(
                'w-0.5 flex-1 group-last:hidden',
                step.state === 'done' ? 'bg-primary' : 'bg-border',
              )}
            />
          </div>
          <div className="grid content-start gap-3 pb-8 group-last:pb-0">
            <h2
              className={cn(
                'pt-0.5 text-lg leading-7',
                step.state === 'todo' ? 'font-semibold text-muted-foreground' : 'font-bold',
              )}
            >
              {step.label}
              <span className="sr-only">. {STATE_TEXT[step.state]}</span>
            </h2>
            {content[step.id]}
          </div>
        </li>
      ))}
    </ol>
  );
}

function StepForm({
  action,
  name,
  hint,
  children,
}: {
  action: (formData: FormData) => void;
  /** Accessible name, for a page that shows more than one form at once. */
  name?: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <form
      action={action}
      aria-label={name}
      className="grid gap-5 rounded-lg bg-card p-5 shadow-(--shadow-card) sm:p-6"
    >
      <p className="text-sm text-muted-foreground">{hint}</p>
      {children}
    </form>
  );
}

function ReasonField({ defaultValue }: { defaultValue?: string }) {
  const id = useId();
  return (
    <Field id={id} label="Motivo" hint="Al menos 10 caracteres. Queda registrado con la decisión.">
      <textarea
        id={id}
        name="reason"
        rows={3}
        defaultValue={defaultValue}
        aria-describedby={`${id}-hint`}
        className={cn(controlClass, 'block resize-y')}
      />
    </Field>
  );
}

function ExpiryField({ defaultValue, earliest }: { defaultValue: string; earliest: string }) {
  const id = useId();
  return (
    <Field id={id} label="Vence el" hint={`A partir del ${dateLabel(earliest)}.`}>
      <input
        id={id}
        name="expires_on"
        type="date"
        min={earliest}
        defaultValue={defaultValue}
        aria-describedby={`${id}-hint`}
        className={cn(controlClass, 'h-11 sm:w-52')}
      />
    </Field>
  );
}
