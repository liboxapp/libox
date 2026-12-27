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
    <div className="flex w-full items-center gap-2 sm:w-auto sm:gap-3">
      <label htmlFor={id} className="shrink-0 text-caption text-secondary-foreground">
        Quién actúa
      </label>
      <div className="relative flex h-11 min-w-0 flex-1 items-center gap-1 rounded-lg border border-input bg-card pr-2 pl-3 sm:gap-2 sm:pr-3 sm:pl-3.5 transition-colors hover:border-foreground has-focus-visible:border-ring has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring">
        <span
          aria-hidden="true"
          data-testid="current-actor"
          className={cn('truncate text-caption font-medium transition-opacity', pending && 'opacity-50')}
        >
          {personLabel(current)}
        </span>
        <ChevronsUpDown aria-hidden="true" className="ml-auto size-4 shrink-0 text-muted-foreground" />
        <select
          id={id}
          value={chosen}
          disabled={!hydrated}
          onChange={(event) => choose(event.target.value)}
          className="absolute -inset-px size-[calc(100%+2px)] cursor-pointer text-body opacity-0 pointer-coarse:text-[1rem]"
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
