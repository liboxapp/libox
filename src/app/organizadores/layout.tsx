import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FlaskConical } from 'lucide-react';
import { LiboxLogo } from '@/components/libox-logo';
import { ActorPicker } from '@/components/organizers/actor-picker';
import { ShownActorProvider } from '@/components/organizers/shown-actor';
import { currentPerson, isLocal, SECTION_PATH } from '@/lib/organizers/local';

/* A plain title here would leave the pages below without the template of the root layout. */
export const metadata: Metadata = {
  title: { default: 'Organizadores', template: '%s · Libox' },
};

/* The environment and the person are read on every request, never during the build. */
export const dynamic = 'force-dynamic';

export default async function OrganizersLayout({ children }: LayoutProps<'/organizadores'>) {
  if (!isLocal()) notFound();
  const current = await currentPerson();
  const actorId = current.ok ? current.data.person.id : '';

  return (
    <div className="flex min-h-dvh flex-col">
      <p className="bg-navy py-2 text-sm text-white">
        <span className="mx-auto flex max-w-5xl items-start gap-2 px-4">
          <FlaskConical aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Entorno local de prueba: datos ficticios y sin cifrar, identidad simulada.
        </span>
      </p>
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2.5">
          <Link
            href={SECTION_PATH}
            aria-label="Libox, organizadores"
            className="flex min-h-11 items-center rounded-md transition-opacity outline-none hover:opacity-80 focus-visible:ring-3 focus-visible:ring-ring/50 active:opacity-60"
          >
            <LiboxLogo />
          </Link>
          {current.ok && <ActorPicker people={current.data.people} current={current.data.person} />}
        </div>
      </header>
      {/*
       * The key starts the page again when another person takes over: it drops the answer given to
       * the previous one, and a «not found» that Next.js would otherwise keep on the same address.
       */}
      <main
        key={actorId}
        className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-10"
      >
        <ShownActorProvider id={actorId}>{children}</ShownActorProvider>
      </main>
    </div>
  );
}
