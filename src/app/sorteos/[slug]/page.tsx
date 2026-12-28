import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Notice } from '@/components/organizers/form-parts';
import { PublicRaffle } from '@/components/raffles/public-raffle';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { buttonVariants } from '@/components/ui/button';
import { catalogPage } from '@/lib/organizers/copy';
import { fetchPublished } from '@/lib/raffles/api';
import { cn } from '@/lib/utils';

/** Once for the title and the page. */
const readRaffle = cache(fetchPublished);

export async function generateMetadata({ params }: PageProps<'/sorteos/[slug]'>): Promise<Metadata> {
  const found = await readRaffle((await params).slug);
  return { title: found.ok ? found.data.title : 'Sorteo' };
}

export default async function PublicRafflePage({ params }: PageProps<'/sorteos/[slug]'>) {
  const found = await readRaffle((await params).slug);
  if (!found.ok && found.status === 404) notFound();

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl grow px-4 py-6 sm:py-10">
        {found.ok ? (
          <PublicRaffle raffle={found.data} now={new Date()} />
        ) : (
          <div className="grid max-w-xl justify-items-start gap-4">
            <h1 className="text-h1">No pudimos cargar este sorteo</h1>
            <Notice>{found.message}</Notice>
            <Link href={catalogPage()} className={cn(buttonVariants({ variant: 'outline' }), 'w-full sm:w-auto')}>
              Ver los sorteos
            </Link>
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
