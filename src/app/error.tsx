'use client';

import { PageFailure, type PageError } from '@/components/page-failure';

/** For the whole site. Without it, Next.js puts its own page, which is in English. */
export default function AppError({ retry }: PageError) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-14">
      <PageFailure retry={retry} />
    </main>
  );
}
