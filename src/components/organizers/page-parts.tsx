import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { SECTION_PATH } from '@/lib/organizers/local';
import { Notice } from './form-parts';

export function BackToList() {
  return (
    <Link
      href={SECTION_PATH}
      className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-md pr-2 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 active:text-primary"
    >
      <ChevronLeft aria-hidden="true" className="size-4" />
      Organizadores
    </Link>
  );
}

/** A page that could not be read. The message already says what to do. */
export function ServiceFailure({ message }: { message: string }) {
  return (
    <div className="grid max-w-xl gap-4">
      <h1 className="text-3xl font-extrabold">No pudimos cargar esta página</h1>
      <Notice>{message}</Notice>
      <BackToList />
    </div>
  );
}
