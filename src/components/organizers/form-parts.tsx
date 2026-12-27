'use client';

import { useId, type ChangeEvent, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/* 16px text: below that, iOS zooms the page when the field takes focus. */
export const controlClass =
  'w-full rounded-md border border-muted-foreground/70 bg-card px-3 py-2.5 text-base text-foreground ' +
  'transition-colors outline-none hover:border-foreground ' +
  'focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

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
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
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
  return (
    <Field id={id} label={label} hint={hint}>
      {rows > 1 ? (
        <textarea {...shared} rows={rows} className={cn(controlClass, 'block resize-y')} />
      ) : (
        <input {...shared} type={type} inputMode={inputMode} autoComplete="off" className={cn(controlClass, className)} />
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
          className={cn(controlClass, 'pl-10 tabular-nums')}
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
        'flex items-start gap-2 rounded-md px-3 py-2.5 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        ok ? 'bg-success/20 text-foreground' : 'bg-destructive/10 text-destructive',
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {children}
    </p>
  );
}

export function SubmitButton({
  sending = false,
  blocked = false,
  variant = 'default',
  children,
}: {
  /** This form is being sent, when it is not React who sends it. */
  sending?: boolean;
  /** Another form of the page is being sent. */
  blocked?: boolean;
  variant?: 'default' | 'outline';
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
      className="w-full aria-disabled:cursor-progress aria-disabled:opacity-60 sm:w-auto sm:justify-self-start"
    >
      {pending && <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />}
      {children}
    </Button>
  );
}
