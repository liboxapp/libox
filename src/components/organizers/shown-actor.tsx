'use client';

import { createContext, useContext, type ReactNode } from 'react';

const ShownActor = createContext('');

/**
 * The person that the header names. It is given by the layout, together with the header: a page read
 * later, when another tab has changed who acts, would name somebody else.
 */
export function ShownActorProvider({ id, children }: { id: string; children: ReactNode }) {
  return <ShownActor value={id}>{children}</ShownActor>;
}

/** Goes in every form, for the action to refuse when who acts is no longer who the page shows. */
export function ShownActorField() {
  return <input type="hidden" name="actor" value={useContext(ShownActor)} />;
}
