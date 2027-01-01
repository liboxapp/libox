'use client';

import { createContext, use, useId, useMemo, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Problems } from '@/lib/organizers/problems';
import { SESSION_OVER, SIGN_IN_PATH } from '@/lib/sign-in';
import { cn } from '@/lib/utils';

/* 16px under a finger, also on the desktop scale: below that, iOS zooms the page when the field takes focus. */
export const controlClass =
  'w-full rounded-md border border-input bg-card px-3 py-2.5 text-body text-foreground pointer-coarse:text-[1rem] ' +
  'transition-colors hover:border-foreground focus-visible:border-ring aria-invalid:scroll-my-24 aria-invalid:border-danger';

const NOTHING: Problems = {};
const Wrong = createContext({ problems: NOTHING, turn: 0 });

/** Goes around the fields of a form, for each one to say what is wrong with it. `turn` tells an answer from the one before. */
export function WithProblems({ problems = NOTHING, turn, children }: { problems?: Problems; turn: number; children: ReactNode }) {
  const value = useMemo(() => ({ problems, turn }), [problems, turn]);
  return <Wrong value={value}>{children}</Wrong>;
}

const isAlone = (problems: Problems) => Object.keys(problems).length === 1;

/** Whether a field of this form already says all that there is to say. */
export const useToldByField = () => isAlone(use(Wrong).problems);

/** What ties a control to its name, its label, its hint and what is wrong with it. */
export function useControl(name: string, hint?: string) {
  const id = useId();
  const isWrong = use(Wrong).problems[name] !== undefined;
  const described = [isWrong && `${id}-problem`, hint && `${id}-hint`].filter(Boolean).join(' ');
  return { id, name, 'aria-invalid': isWrong || undefined, 'aria-describedby': described || undefined };
}

/** Whoever sent the form goes on from the first field to correct, which is brought to the screen. */
function focusIfFirst(node: HTMLElement | null) {
  const first = node?.closest('form')?.querySelector<HTMLElement>('[aria-invalid=true]');
  if (node && first?.getAttribute('aria-describedby')?.split(' ').includes(node.id)) first.focus();
}

/**
 * A date that is half written goes out as if it were empty, and React would then take away what there is.
 * For a form that is sent by its action: the browser says it, and nothing goes out.
 */
export function stopAtHalfDate(event: FormEvent<HTMLFormElement>) {
  const half = [...event.currentTarget.querySelectorAll('input')].find(({ validity }) => validity.badInput);
  if (!half) return;
  event.preventDefault();
  half.reportValidity();
}

/** With several, what is next to the button is read aloud, and not each of them. */
export function FieldProblem({ id, name }: { id: string; name: string }) {
  const { problems, turn } = use(Wrong);
  if (problems[name] === undefined) return null;
  return (
    <p
      key={turn}
      ref={focusIfFirst}
      id={`${id}-problem`}
      role={isAlone(problems) ? 'alert' : undefined}
      className="flex animate-in items-start gap-1.5 text-caption font-medium text-danger duration-(--motion-state) ease-enter fade-in"
    >
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {problems[name]}
    </p>
  );
}

export function Field({
  id,
  name,
  label,
  hint,
  children,
}: {
  id: string;
  /** For what is wrong with it, which goes under the control. */
  name?: string;
  label: string;
  /** Rendered with the id `${id}-hint`, for the control to point at. */
  hint?: string;
  children: ReactNode;
}) {
  return (
    // Without this column, the widest control would set how narrow the page can be.
    <div className="grid grid-cols-1 gap-1.5">
      <label htmlFor={id} className="text-caption font-medium">
        {label}
      </label>
      {children}
      {name && <FieldProblem id={id} name={name} />}
      {hint && (
        <p id={`${id}-hint`} className="text-caption text-secondary-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

/**
 * For what cannot wrap its text, a date or a select. With the text enlarged, it is this that scrolls and
 * not the page, and nothing is cut. The padding is for the ring of the focus.
 */
export function Unwrapped({ children }: { children: ReactNode }) {
  return (
    <div className="-m-1 overflow-x-auto p-1">
      <div className="relative min-w-max">{children}</div>
    </div>
  );
}

type ControlProps = { name: string; label: string; hint?: string; defaultValue?: string };

export function TextField({
  label,
  hint,
  rows = 1,
  type = 'text',
  inputMode,
  className,
  ...control
}: ControlProps & {
  rows?: number;
  type?: string;
  inputMode?: 'numeric';
  max?: string;
  className?: string;
  onChange?: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
}) {
  const shared = { ...control, ...useControl(control.name, hint) };
  const input = <input {...shared} type={type} inputMode={inputMode} autoComplete="off" className={cn(controlClass, className)} />;
  return (
    <Field id={shared.id} name={control.name} label={label} hint={hint}>
      {rows > 1 ? (
        <textarea {...shared} rows={rows} className={cn(controlClass, 'block resize-y')} />
      ) : (
        type.startsWith('date') ? <Unwrapped>{input}</Unwrapped> : input
      )}
    </Field>
  );
}

/** An amount in soles, as it is typed. */
export function MoneyField({ label, hint, ...control }: ControlProps) {
  const tied = useControl(control.name, hint);
  return (
    <Field id={tied.id} name={control.name} label={label} hint={hint}>
      <div className="relative sm:w-52">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
        >
          S/
        </span>
        <input
          {...control}
          {...tied}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          className={cn(controlClass, 'pl-[calc(--spacing(4)+1.5rem)] tabular-nums')}
        />
      </div>
    </Field>
  );
}

export function ReasonField({ defaultValue }: { defaultValue?: string }) {
  return (
    <TextField
      name="reason"
      label="Motivo"
      hint="Al menos 10 caracteres. Queda registrado con la decisión."
      rows={3}
      defaultValue={defaultValue}
    />
  );
}

/** The form that was sent disappears, with a success above all: the notice takes the focus, and is read aloud. */
const focusOnMount = (node: HTMLElement | null) => node?.focus();

/** What the service answered. */
export function Notice({ ok = false, focus = ok, children }: { ok?: boolean; focus?: boolean; children: ReactNode }) {
  const Icon = ok ? CircleCheck : CircleAlert;
  return (
    <p
      ref={focus ? focusOnMount : undefined}
      tabIndex={focus ? -1 : undefined}
      role={ok ? 'status' : 'alert'}
      className={cn(
        'flex animate-in items-start gap-2 rounded-md px-3 py-2.5 text-body font-medium duration-(--motion-state) ease-enter fade-in',
        ok ? 'bg-success-bg text-success' : 'bg-danger-bg text-danger',
      )}
    >
      <Icon aria-hidden="true" className="mt-1 size-4 shrink-0" />
      {children === SESSION_OVER ? (
        <span>
          {children}{' '}
          <a href={SIGN_IN_PATH} target="_blank" className="underline underline-offset-4 hover:no-underline">
            Ingresar
          </a>
        </span>
      ) : (
        children
      )}
    </p>
  );
}

/** The answer to the form it is in, next to its button. */
export function FormAnswer({ ok, children }: { ok?: boolean; children: ReactNode }) {
  const { turn } = use(Wrong);
  return useToldByField() ? null : <Notice key={turn} ok={ok}>{children}</Notice>;
}

export function SubmitButton({
  sending = false,
  blocked = false,
  variant = 'default',
  className,
  children,
}: {
  /** This form is being sent, when it is not React who sends it. */
  sending?: boolean;
  /** Another form of the page is being sent. */
  blocked?: boolean;
  variant?: 'default' | 'outline';
  className?: string;
  children: ReactNode;
}) {
  const pending = useFormStatus().pending || sending;
  return (
    <Button
      type="submit"
      variant={variant}
      disabled={pending || blocked}
      // Stays focusable, so that whoever uses a keyboard does not lose their place.
      focusableWhenDisabled
      className={cn('w-full aria-disabled:cursor-progress aria-disabled:opacity-60 sm:w-auto sm:justify-self-start', className)}
    >
      {pending && <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />}
      {children}
    </Button>
  );
}
