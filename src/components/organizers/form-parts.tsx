'use client';

import type { ReactNode } from 'react';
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

/** What the service answered: a rejection interrupts, a success is only announced. */
export function Notice({ ok = false, children }: { ok?: boolean; children: ReactNode }) {
  const Icon = ok ? CircleCheck : CircleAlert;
  return (
    <p
      role={ok ? 'status' : 'alert'}
      className={cn(
        'flex items-start gap-2 rounded-md px-3 py-2.5 text-sm font-medium',
        ok ? 'bg-success/20 text-foreground' : 'bg-destructive/10 text-destructive',
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {children}
    </p>
  );
}

export function SubmitButton({
  blocked = false,
  variant = 'default',
  children,
}: {
  /** Another form of the page is being sent. */
  blocked?: boolean;
  variant?: 'default' | 'outline';
  children: ReactNode;
}) {
  const { pending } = useFormStatus();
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
