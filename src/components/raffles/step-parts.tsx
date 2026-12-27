'use client';

import { useId, useState, useTransition, type ReactNode } from 'react';
import { chooseActor } from '@/app/organizadores/actions';
import { Notice, SubmitButton } from '@/components/organizers/form-parts';
import { ShownActorField } from '@/components/organizers/shown-actor';
import { Button } from '@/components/ui/button';
import type { Person } from '@/lib/organizers/api';
import { personLabel } from '@/lib/organizers/copy';
import type { StepResult } from '@/lib/raffles/raffle';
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
  if (!answer || !steps.includes(answer.step)) return null;
  return (
    <Notice key={answer.turn} ok={answer.ok} focus={focus}>
      {answer.message}
    </Notice>
  );
}

/** Next leaves the page when it cannot read it again, and what was typed would go with it. */
export const isWebThere = () =>
  fetch(window.location.href, { method: 'HEAD' }).then(
    ({ ok }) => ok,
    () => false,
  );

/**
 * What had the focus goes away when another person takes over, or when a purchase starts again. The
 * focus goes on in the step that comes, not at the top. A form that is folded cannot take it.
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
  submit: string;
  variant?: 'default' | 'outline';
  children?: ReactNode;
}) {
  return (
    <form
      aria-label={name}
      onSubmit={(event) => {
        event.preventDefault();
        if (!sending && !blocked) send(new FormData(event.currentTarget));
      }}
      className="grid gap-5 rounded-lg bg-card p-5 shadow-(--shadow-card) sm:p-6"
    >
      <ShownActorField />
      <p
        ref={takeDueFocus}
        tabIndex={-1}
        className="rounded-sm text-sm text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {hint}
      </p>
      {children}
      <SubmitButton sending={sending} blocked={blocked} variant={variant}>
        {submit}
      </SubmitButton>
    </form>
  );
}

export function Checkbox({ name, value, children }: { name: string; value?: string; children: ReactNode }) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md py-2 text-sm font-medium">
      <input
        id={id}
        name={name}
        value={value}
        type="checkbox"
        className="mt-px size-5 shrink-0 cursor-pointer accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      {children}
    </label>
  );
}

export function ChangedSince() {
  return <span className="block font-normal text-muted-foreground">Cambió desde que se aceptó.</span>;
}

const turnClass = 'rounded-lg border-2 border-dashed border-border p-5';

/** The staff is not told who the owner is. */
export function OwnersTurn() {
  return <p className={cn(turnClass, 'text-sm text-muted-foreground')}>Le toca al titular del sorteo.</p>;
}

/** The step is for somebody else. In local anybody can act as anybody. */
export function TurnOf({ person, isValuing }: { person?: Person; isValuing?: boolean }) {
  const [pending, startTransition] = useTransition();
  if (!person) return null;
  return (
    <div className={cn(turnClass, 'grid gap-3 sm:flex sm:items-center sm:justify-between sm:gap-6')}>
      <p className="text-sm text-muted-foreground">
        {isValuing ? 'La valoración la lleva' : 'Le toca a'} <span className="font-medium text-foreground">{personLabel(person)}</span>.
      </p>
      <Button
        variant="outline"
        disabled={pending}
        focusableWhenDisabled
        onClick={() =>
          startTransition(async () => {
            focusNextStep();
            await chooseActor(person.id);
          })
        }
        className="w-full aria-disabled:cursor-progress aria-disabled:opacity-60 sm:w-auto"
      >
        Actuar como {person.name}
      </Button>
    </div>
  );
}

const summaryClass =
  'min-h-11 cursor-pointer content-center rounded-md text-sm font-medium text-muted-foreground outline-none ' +
  'transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 active:text-primary';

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
      className="max-h-80 overflow-y-auto rounded-md bg-muted px-4 py-3 text-sm leading-6 whitespace-pre-wrap wrap-anywhere outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {children}
    </div>
  );
}
