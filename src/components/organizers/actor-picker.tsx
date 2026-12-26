'use client';

import { useId, useOptimistic, useSyncExternalStore, useTransition } from 'react';
import { ChevronsUpDown } from 'lucide-react';
import { chooseActor } from '@/app/organizadores/actions';
import type { Person } from '@/lib/organizers/api';
import { personLabel } from '@/lib/organizers/copy';
import { cn } from '@/lib/utils';

const subscribeToNothing = () => () => {};

/** False in the HTML of the server, true once this component answers to events. */
function useHydrated() {
  return useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
}

/**
 * The native select lies, transparent, over the text of who acts. The text only changes when the
 * server confirms the change, so it never names a person the next action would not go out as.
 */
export function ActorPicker({ people, current }: { people: Person[]; current: Person }) {
  const id = useId();
  const hydrated = useHydrated();
  const [pending, startTransition] = useTransition();
  const [chosen, setChosen] = useOptimistic(current.id);

  function choose(personId: string) {
    startTransition(async () => {
      setChosen(personId);
      await chooseActor(personId);
    });
  }

  return (
    <div className="flex w-full items-center gap-3 sm:w-auto">
      <label htmlFor={id} className="shrink-0 text-sm text-muted-foreground">
        Quién actúa
      </label>
      <div className="relative flex h-11 min-w-0 flex-1 items-center gap-2 rounded-lg border border-muted-foreground/70 bg-card pr-3 pl-3.5 transition-colors hover:border-foreground has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
        <span
          aria-hidden="true"
          data-testid="current-actor"
          className={cn('truncate text-sm font-medium transition-opacity', pending && 'opacity-50')}
        >
          {personLabel(current)}
        </span>
        <ChevronsUpDown aria-hidden="true" className="ml-auto size-4 shrink-0 text-muted-foreground" />
        <select
          id={id}
          value={chosen}
          disabled={!hydrated}
          onChange={(event) => choose(event.target.value)}
          className="absolute -inset-px size-[calc(100%+2px)] cursor-pointer text-base opacity-0"
        >
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {personLabel(person)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
