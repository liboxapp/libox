'use client';

import { PageFailure, WayOut, type PageError } from '@/components/page-failure';
import { cn, pageWidth } from '@/lib/utils';

/** For what has no nearer one, under the root layout. Without it, Next.js puts its own page, which is in English. */
export default function AppError({ retry }: PageError) {
  return (
    <main className={cn(pageWidth, 'grid gap-4 py-14')}>
      <PageFailure retry={retry} />
      <WayOut />
    </main>
  );
}
