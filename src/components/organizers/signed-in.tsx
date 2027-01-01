import type { ReactNode } from 'react';
import { endSession } from '@/app/ingresar/actions';
import { SubmitButton } from './form-parts';

/** Who is signed in, and the way out. */
export function SignedIn({ children }: { children: ReactNode }) {
  return (
    <form action={endSession} className="flex min-w-0 items-center gap-3 sm:gap-4">
      {children}
      <SubmitButton variant="outline" className="w-auto">
        Salir
      </SubmitButton>
    </form>
  );
}
