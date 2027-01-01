'use client';

import { useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { endSession } from '@/app/ingresar/actions';
import { FieldProblem, Notice, SubmitButton, useControl, useToldByField, WithProblems } from '@/components/organizers/form-parts';
import { ShownActorField } from '@/components/organizers/shown-actor';
import type { StepResult } from '@/lib/raffles/raffle';
import { RETURN_FIELD } from '@/lib/sign-in';
import { cn } from '@/lib/utils';

/** `turn` tells an answer from an equal one before it, for it to be read aloud again. */
export type Answer = StepResult & {
  turn: number;
  step: string;
  /** The order that was being paid. */
  order?: string;
  /** Of the order that was being made. */
  trace?: string;
  /** What was sent, for its form not to come back empty. */
  fields?: Record<string, string>;
};

/** What a step was answered, for whoever asks with one of its names. */
export function AnswerTo({ answer, steps, focus }: { answer: Answer | null; steps: string[]; focus?: boolean }) {
  const isTold = useToldByField();
  if (!answer || !steps.includes(answer.step) || isTold) return null;
  return (
    <Notice key={answer.turn} ok={answer.ok} focus={focus}>
      {answer.message}
    </Notice>
  );
}

/**
 * Next leaves the page when it cannot read it again, or when it leads to the sign-in, and what was typed
 * would go with it. On a network that says nothing, whoever sent the form waits no longer than this.
 */
export const isWebThere = () =>
  fetch(window.location.href, { method: 'HEAD', signal: AbortSignal.timeout(5000) }).then(
    ({ ok, redirected }) => ok && !redirected,
    () => false,
  );

/**
 * What had the focus goes away when a purchase starts again. The focus goes on in the step that comes,
 * not at the top. A form that is folded cannot take it.
 */
let focusIsDue = false;
export const focusNextStep = () => {
  focusIsDue = true;
};
export const takeDueFocus = (node: HTMLElement | null) => {
  if (!node || !focusIsDue || node.closest('details:not([open])')) return;
  focusIsDue = false;
  node.focus();
};

/**
 * One step. It sends itself instead of being the action of React, which would empty the fields after
 * every answer: whatever was typed stays when the service refuses it.
 */
export function StepForm({
  name,
  hint,
  send,
  sending,
  blocked,
  answer,
  submit,
  variant,
  children,
}: {
  name: string;
  hint: ReactNode;
  send: (formData: FormData) => void;
  sending: boolean;
  /** Another form of the page is being sent. */
  blocked: boolean;
  /** The last one that this form got, for its fields to say what is wrong with each. */
  answer?: Answer | null;
  submit: string;
  variant?: 'default' | 'outline';
  children?: ReactNode;
}) {
  return (
    <form
      aria-label={name}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!sending && !blocked) send(new FormData(event.currentTarget));
      }}
      className="grid gap-5 rounded-lg bg-card p-5 shadow-decision sm:p-6"
    >
      <ShownActorField />
      <p
        ref={takeDueFocus}
        tabIndex={-1}
        className="rounded-sm text-secondary-foreground"
      >
        {hint}
      </p>
      <WithProblems problems={answer?.problems} turn={answer?.turn ?? 0}>{children}</WithProblems>
      <SubmitButton sending={sending} blocked={blocked} variant={variant}>
        {submit}
      </SubmitButton>
    </form>
  );
}

export function Checkbox({ name, value, defaultChecked, children }: { name: string; value?: string; defaultChecked?: boolean; children: ReactNode }) {
  const control = useControl(name);
  return (
    <div>
      <label htmlFor={control.id} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md py-2 font-medium">
        <input {...control} value={value} defaultChecked={defaultChecked} type="checkbox" className="mt-0.5 size-5 shrink-0 cursor-pointer" />
        {children}
      </label>
      <FieldProblem id={control.id} name={name} />
    </div>
  );
}

export function ChangedSince() {
  return <span className="block font-normal text-secondary-foreground">Cambió desde que se aceptó.</span>;
}

const turnClass = 'rounded-lg border-2 border-dashed border-border p-5';

/** The staff is not told who the owner is. */
export function OwnersTurn({ of }: { of: 'sorteo' | 'organizador' }) {
  return <p className={cn(turnClass, 'text-secondary-foreground')}>Le toca al titular del {of}.</p>;
}

/** Leaves, and comes back here as somebody else. In local one person plays all the parts. */
export function SwitchAccount({ children }: { children: ReactNode }) {
  const here = usePathname();
  return (
    <form action={endSession} className={cn(turnClass, 'grid gap-3 sm:flex sm:items-center sm:justify-between sm:gap-6')}>
      <input type="hidden" name={RETURN_FIELD} value={here} />
      <p className="text-secondary-foreground">{children}</p>
      <SubmitButton variant="outline">Entrar con otra cuenta</SubmitButton>
    </form>
  );
}

/** The step is for somebody else of the staff. */
export function TurnOf({ role, isValuing }: { role: string; isValuing?: boolean }) {
  return (
    <SwitchAccount>
      {isValuing ? 'Este paso lo lleva' : 'Le toca a'} <span className="font-medium text-foreground">{role}</span>.
    </SwitchAccount>
  );
}

const summaryClass =
  'min-h-11 cursor-pointer content-center rounded-md text-caption font-medium text-secondary-foreground ' +
  'transition-colors hover:text-foreground active:text-primary';

/** `open` is only how it starts: then it is up to whoever reads. */
export function Details({ summary, open, children }: { summary: string; open?: boolean; children: ReactNode }) {
  const [startsOpen] = useState(open);
  return (
    <details open={startsOpen}>
      <summary className={summaryClass}>{summary}</summary>
      <div className="pt-2">{children}</div>
    </details>
  );
}

/** The terms as they were written, with their lines. */
export function TermsText({ children }: { children: string }) {
  return (
    <div
      role="region"
      aria-label="Bases del sorteo"
      tabIndex={0}
      className="max-h-80 overflow-y-auto rounded-md bg-muted px-4 py-3 whitespace-pre-wrap wrap-anywhere"
    >
      {children}
    </div>
  );
}
