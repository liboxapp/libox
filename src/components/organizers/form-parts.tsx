'use client';

import { useId, type ChangeEvent, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SESSION_OVER, SIGN_IN_PATH } from '@/lib/sign-in';
import { cn } from '@/lib/utils';

/* 16px under a finger, also on the desktop scale: below that, iOS zooms the page when the field takes focus. */
export const controlClass =
  'w-full rounded-md border border-input bg-card px-3 py-2.5 text-body text-foreground pointer-coarse:text-[1rem] ' +
  'transition-colors hover:border-foreground focus-visible:border-ring';

export function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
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
  const id = useId();
  const shared = { id, 'aria-describedby': hint && `${id}-hint`, ...control };
  const input = <input {...shared} type={type} inputMode={inputMode} autoComplete="off" className={cn(controlClass, className)} />;
  return (
    <Field id={id} label={label} hint={hint}>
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
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint}>
      <div className="relative sm:w-52">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
        >
          S/
        </span>
        <input
          {...control}
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-describedby={hint && `${id}-hint`}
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
