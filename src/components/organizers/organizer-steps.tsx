'use client';

import type { ReactNode } from 'react';
import { takeStep, type StepState } from '@/app/organizadores/actions';
import { OwnersTurn, TurnOf } from '@/components/raffles/step-parts';
import type { Organizer, Person } from '@/lib/organizers/api';
import { dateLabel, organizerPath, STEP_ROLES, type StepId } from '@/lib/organizers/copy';
import type { Problems } from '@/lib/organizers/problems';
import { ALREADY_DONE, MAYBE_DONE } from '@/lib/raffles/raffle';
import { cn } from '@/lib/utils';
import { controlClass, Field, FormAnswer, Notice, ReasonField, stopAtHalfDate, SubmitButton, Unwrapped, useControl, WithProblems } from './form-parts';
import { typedIn, useSentAction } from './sent-action';
import { ShownActorField } from './shown-actor';
import { StepList } from './step-list';

function lostStep(previous: StepState, formData: FormData): NonNullable<StepState> {
  const step = typedIn(formData, 'step');
  const typed = { reason: typedIn(formData, 'reason'), expiresOn: typedIn(formData, 'expires_on') };
  return { step, ok: false, lost: true, message: MAYBE_DONE, typed: { ...previous?.typed, [step]: typed } };
}

/** The step that waits for somebody. After a file that was rejected or has expired, the page has none to offer yet. */
function waitingStep({ status, kyb_status }: Organizer): StepId | null {
  if (status !== 'PENDING_KYB') return null;
  if (kyb_status === null) return 'submit';
  if (kyb_status === 'PENDING') return 'approve';
  return kyb_status === 'APPROVED' ? 'activate' : null;
}

/**
 * The path to «Activo», with each action inside the step it completes, for whoever takes it. The rest
 * are told whose turn it is. It stays mounted whatever the state is, so the answer to an action is
 * still there when its form is gone.
 */
export function OrganizerSteps({
  organizer,
  person,
  defaultExpiry,
  earliestExpiry,
}: {
  organizer: Organizer;
  person: Person;
  defaultExpiry: string;
  earliestExpiry: string;
}) {
  const [answered, action, pending, turn] = useSentAction(takeStep, lostStep);
  const { status, kyb_status: kybStatus } = organizer;
  const done: Partial<Record<string, boolean>> = {
    submit: kybStatus !== null,
    approve: kybStatus === 'APPROVED',
    activate: status === 'ACTIVE',
  };
  /** What nobody knew then, the page may know now. */
  const isKnown = answered?.lost && done[answered.step];
  const answer = isKnown ? { ...answered, ok: true, message: ALREADY_DONE } : answered;
  const path = organizerPath(status, kybStatus);
  const waiting = waitingStep(organizer);

  const notice = (step: StepId) =>
    answer?.step === step ? <Notice key={turn} ok={answer.ok}>{answer.message}</Notice> : null;

  /** Within its form, where the fields say what is wrong with each. */
  const answerIn = (step: StepId) => answer?.step === step && <FormAnswer ok={answer.ok}>{answer.message}</FormAnswer>;
  const sent = (step: StepId) => ({ action, turn, problems: answer?.step === step ? answer.problems : undefined });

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
      waiting === 'submit' && !person.staff ? (
        <StepForm {...sent('submit')} hint="Preséntalo para que se pueda revisar.">
          {hidden('submit')}
          {answerIn('submit')}
          <SubmitButton blocked={pending}>Presentar expediente</SubmitButton>
        </StepForm>
      ) : (
        <>
          {notice('submit')}
          {waiting === 'submit' && <OwnersTurn of="organizador" />}
        </>
      ),
    approve:
      waiting === 'approve' && STEP_ROLES.approve.includes(person.role) ? (
        <StepForm {...sent('approve')} name="Aprobar expediente" hint="Revisa el expediente antes de aprobarlo.">
          {hidden('approve')}
          <ReasonField defaultValue={answer?.typed.approve?.reason} />
          <ExpiryField
            defaultValue={answer?.typed.approve?.expiresOn ?? defaultExpiry}
            earliest={earliestExpiry}
          />
          {answerIn('approve')}
          <SubmitButton blocked={pending}>Aprobar expediente</SubmitButton>
        </StepForm>
      ) : (
        <>
          {notice('approve')}
          {waiting === 'approve' && <TurnOf role={STEP_ROLES.approve[0]} />}
        </>
      ),
    activate:
      // Also before the file is approved: the service says what is missing.
      status === 'PENDING_KYB' && kybStatus !== null && STEP_ROLES.activate.includes(person.role) ? (
        <StepForm
          {...sent('activate')}
          name="Activar organizador"
          hint="Para activarlo hace falta un expediente aprobado y vigente."
        >
          {hidden('activate')}
          <ReasonField defaultValue={answer?.typed.activate?.reason} />
          {answerIn('activate')}
          <SubmitButton blocked={pending} variant={kybStatus === 'APPROVED' ? 'default' : 'outline'}>
            Activar organizador
          </SubmitButton>
        </StepForm>
      ) : (
        <>
          {notice('activate')}
          {waiting === 'activate' && <TurnOf role={STEP_ROLES.activate[0]} />}
        </>
      ),
  };

  return <StepList label="Camino hasta «Activo»" path={path} content={content} />;
}

function StepForm({
  action,
  turn,
  problems,
  name,
  hint,
  children,
}: {
  action: (formData: FormData) => void;
  turn: number;
  problems?: Problems;
  /** Accessible name, for a page that shows more than one form at once. */
  name?: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <form
      action={action}
      noValidate
      onSubmit={stopAtHalfDate}
      aria-label={name}
      className="grid gap-5 rounded-lg bg-card p-5 shadow-decision sm:p-6"
    >
      <p className="text-secondary-foreground">{hint}</p>
      <WithProblems problems={problems} turn={turn}>{children}</WithProblems>
    </form>
  );
}

function ExpiryField({ defaultValue, earliest }: { defaultValue: string; earliest: string }) {
  const hint = `A partir del ${dateLabel(earliest)}.`;
  const control = useControl('expires_on', hint);
  return (
    <Field id={control.id} name="expires_on" label="Vence el" hint={hint}>
      <Unwrapped>
        <input
          {...control}
          type="date"
          min={earliest}
          defaultValue={defaultValue}
          className={cn(controlClass, 'h-[2.75rem] sm:w-52')}
        />
      </Unwrapped>
    </Field>
  );
}
