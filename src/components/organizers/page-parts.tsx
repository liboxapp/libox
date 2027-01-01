import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import Link from '@/components/link';
import { SECTION_PATH } from '@/lib/organizers/copy';
import { Notice } from './form-parts';

export function BackToList() {
  return <BackLink href={SECTION_PATH}>Organizadores</BackLink>;
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="-ml-1 inline-flex min-h-11 items-center gap-1 justify-self-start rounded-md pr-2 text-caption font-medium text-secondary-foreground transition-colors hover:text-foreground active:text-primary"
    >
      <ChevronLeft aria-hidden="true" className="size-4 shrink-0" />
      <span className="wrap-anywhere">{children}</span>
    </Link>
  );
}

/** A page that could not be read. The message already says what to do. */
export function ServiceFailure({ message }: { message: string }) {
  return (
    <div className="grid max-w-xl gap-4">
      <h1 className="text-h1">No pudimos cargar esta página</h1>
      <Notice>{message}</Notice>
      <BackToList />
    </div>
  );
}
