import type { Metadata } from 'next';
import { LiboxLogo } from '@/components/libox-logo';
import Link from '@/components/link';
import { LocalNotice } from '@/components/local-notice';
import { ShownActorProvider } from '@/components/organizers/shown-actor';
import { SignedIn } from '@/components/organizers/signed-in';
import { buttonVariants } from '@/components/ui/button';
import { currentPerson, SECTION_PATH } from '@/lib/organizers/local';
import { SIGN_IN_PATH } from '@/lib/sign-in';
import { cn, pageWidth } from '@/lib/utils';

/* A plain title here would leave the pages below without the template of the root layout. */
export const metadata: Metadata = {
  title: { default: 'Organizadores', template: '%s en Libox' },
};

/* The environment and the person are read on every request, never during the build. */
export const dynamic = 'force-dynamic';

export default async function OrganizersLayout({ children }: LayoutProps<'/organizadores'>) {
  const current = await currentPerson();
  const actorId = current.ok ? current.data.person.id : '';

  return (
    <div className="flex min-h-dvh flex-col">
      <LocalNotice />
      <header className="border-b border-border bg-card">
        <div className={cn(pageWidth, 'flex items-center justify-between gap-4 py-2.5')}>
          <Link
            href={SECTION_PATH}
            aria-label="Libox, organizadores"
            className="flex min-h-11 shrink-0 items-center rounded-md transition-opacity hover:opacity-80 active:opacity-60"
          >
            <LiboxLogo />
          </Link>
          {current.ok ? (
            <SignedIn>
              <p data-testid="current-actor" className="grid min-w-0 text-right text-caption">
                <span className="truncate font-medium">{current.data.person.name}</span>{' '}
                {current.data.person.role && (
                  <span className="truncate text-secondary-foreground">{current.data.person.role}</span>
                )}
              </p>
            </SignedIn>
          ) : (
            <Link href={SIGN_IN_PATH} className={buttonVariants({ variant: 'outline' })}>
              Ingresar
            </Link>
          )}
        </div>
      </header>
      {/*
       * The key starts the page again when another person takes over: it drops the answer given to
       * the previous one, and a «not found» that Next.js would otherwise keep on the same address.
       */}
      <main
        key={actorId}
        className={cn(pageWidth, 'flex-1 py-6 sm:py-10')}
      >
        <ShownActorProvider id={actorId}>{children}</ShownActorProvider>
      </main>
    </div>
  );
}
