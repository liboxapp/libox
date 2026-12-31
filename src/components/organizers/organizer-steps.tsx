'use client';

import { useId, type ReactNode } from 'react';
import { takeStep, type StepState } from '@/app/organizadores/actions';
import type { Organizer } from '@/lib/organizers/api';
import { dateLabel, organizerPath, type StepId } from '@/lib/organizers/copy';
import { ALREADY_DONE, MAYBE_DONE } from '@/lib/raffles/raffle';
import { cn } from '@/lib/utils';
import { controlClass, Field, Notice, ReasonField, SubmitButton, Unwrapped } from './form-parts';
import { typedIn, useSentAction } from './sent-action';
import { ShownActorField } from './shown-actor';
import { StepList } from './step-list';

function lostStep(previous: StepState, formData: FormData): NonNullable<StepState> {
  const step = typedIn(formData, 'step');
  const typed = { reason: typedIn(formData, 'reason'), expiresOn: typedIn(formData, 'expires_on') };
  return { step, ok: false, lost: true, message: MAYBE_DONE, typed: { ...previous?.typed, [step]: typed } };
}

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
  const [answered, action, pending, turn] = useSentAction(takeStep, lostStep);
  const { status, kyb_status: kybStatus } = organizer;
  const isPending = status === 'PENDING_KYB';
  const done: Partial<Record<string, boolean>> = {
    submit: kybStatus !== null,
    approve: kybStatus === 'APPROVED',
    activate: status === 'ACTIVE',
  };
  /** What nobody knew then, the page may know now. */
  const isKnown = answered?.lost && done[answered.step];
  const answer = isKnown ? { ...answered, ok: true, message: ALREADY_DONE } : answered;
  const path = organizerPath(status, kybStatus);

  const notice = (step: StepId) =>
    answer?.step === step ? <Notice key={turn} ok={answer.ok}>{answer.message}</Notice> : null;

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

  return <StepList label="Camino hasta «Activo»" path={path} content={content} />;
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
      className="grid gap-5 rounded-lg bg-card p-5 shadow-decision sm:p-6"
    >
      <p className="text-secondary-foreground">{hint}</p>
      {children}
    </form>
  );
}

function ExpiryField({ defaultValue, earliest }: { defaultValue: string; earliest: string }) {
  const id = useId();
  return (
    <Field id={id} label="Vence el" hint={`A partir del ${dateLabel(earliest)}.`}>
      <Unwrapped>
        <input
          id={id}
          name="expires_on"
          type="date"
          min={earliest}
          defaultValue={defaultValue}
          aria-describedby={`${id}-hint`}
          className={cn(controlClass, 'h-[2.75rem] sm:w-52')}
        />
      </Unwrapped>
    </Field>
  );
}
