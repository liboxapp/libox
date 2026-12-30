import { endSession } from '@/app/ingresar/actions';
import type { Person } from '@/lib/organizers/api';
import { SubmitButton } from './form-parts';

export function SignedIn({ person }: { person: Person }) {
  return (
    <form action={endSession} className="flex min-w-0 items-center gap-3 sm:gap-4">
      <p data-testid="current-actor" className="grid min-w-0 text-right text-caption">
        <span className="truncate font-medium">{person.name}</span>{' '}
        <span className="truncate text-secondary-foreground">{person.role}</span>
      </p>
      <SubmitButton variant="outline" className="w-auto">
        Salir
      </SubmitButton>
    </form>
  );
}
