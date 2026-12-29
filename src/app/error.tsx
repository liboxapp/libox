'use client';

import { PageFailure, WayOut, type PageError } from '@/components/page-failure';

/** For what has no nearer one, under the root layout. Without it, Next.js puts its own page, which is in English. */
export default function AppError({ retry }: PageError) {
  return (
    <main className="mx-auto grid w-full max-w-6xl gap-4 px-4 py-14">
      <PageFailure retry={retry} />
      <WayOut retry={retry} />
    </main>
  );
}
