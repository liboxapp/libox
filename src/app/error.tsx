'use client';

import Link from 'next/link';
import { PageFailure, type PageError } from '@/components/page-failure';
import { buttonVariants } from '@/components/ui/button';
import { catalogPage } from '@/lib/organizers/copy';
import { cn } from '@/lib/utils';

/** For what has no nearer one, under the root layout. Without it, Next.js puts its own page, which is in English. */
export default function AppError({ retry }: PageError) {
  return (
    <main className="mx-auto grid w-full max-w-6xl gap-4 px-4 py-14">
      <PageFailure retry={retry} />
      <Link href={catalogPage()} className={cn(buttonVariants({ variant: 'outline' }), 'w-full sm:w-auto sm:justify-self-start')}>
        Ver los sorteos
      </Link>
    </main>
  );
}
