'use client';

import { useActionState } from 'react';
import { unstable_rethrow, useRouter } from 'next/navigation';
import { isWebThere } from '@/components/raffles/step-parts';

/**
 * The action of a form, whose answer can also be lost between the browser and the web. The error would
 * take the page away, with what was typed: `lost` says what to show instead. The turn, which comes last,
 * tells an answer from an equal one before it, for the notice to be read aloud again.
 */
export function useSentAction<State>(
  action: (previous: State | null, formData: FormData) => Promise<State | null>,
  lost: (previous: State | null, formData: FormData) => State,
) {
  const router = useRouter();
  const send = async (previous: State | null, formData: FormData): Promise<State | null> => {
    try {
      return await action(previous, formData);
    } catch (error) {
      // This is how Next.js goes on to another page.
      unstable_rethrow(error);
      // It may be done, and then the page says so.
      if (await isWebThere()) router.refresh();
      return lost(previous, formData);
    }
  };
  const [{ state, turn }, sendNext, pending] = useActionState(
    async (last: { state: State | null; turn: number }, formData: FormData) => ({ state: await send(last.state, formData), turn: last.turn + 1 }),
    { state: null, turn: 0 },
  );
  return [state, sendNext, pending, turn] as const;
}

/**
 * React empties a form when its action answers, and tells no handler of its own. With this as its ref, a
 * form keeps what was typed, a password too, and the answer does not have to bring it back.
 */
export function keepTyped(form: HTMLFormElement) {
  const stop = (event: Event) => event.preventDefault();
  form.addEventListener('reset', stop);
  return () => form.removeEventListener('reset', stop);
}

export const typedIn = (formData: FormData, name: string) => String(formData.get(name) ?? '');
