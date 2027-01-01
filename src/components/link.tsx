'use client';

import type { ComponentProps } from 'react';
import { createPortal } from 'react-dom';
// eslint-disable-next-line no-restricted-imports -- This is the only place for it.
import NextLink, { useLinkStatus } from 'next/link';

/**
 * Every link of Libox. Next.js leaves the page as it was until the next one is ready, and on a slow
 * network it looked as if nothing had been pressed.
 */
export default function Link({ children, ...props }: ComponentProps<typeof NextLink>) {
  return (
    <NextLink {...props}>
      {children}
      <PageOnItsWay />
    </NextLink>
  );
}

/**
 * A bar at the top, in the same place whatever was pressed, so nothing moves. It does not say how much
 * is left, because nobody knows. It is late on purpose: most pages arrive before it is seen.
 */
function PageOnItsWay() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return createPortal(
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 animate-in fade-in delay-150 duration-(--motion-state) fill-mode-backwards"
    >
      {/* The white line is for the dark notice of the test environments, where violet does not stand out. */}
      <div className="h-1 border-b border-white bg-primary motion-safe:animate-waiting" />
      <span className="sr-only">Cargando la página…</span>
    </div>,
    document.body,
  );
}
