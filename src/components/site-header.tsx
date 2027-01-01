import { LiboxLogo } from '@/components/libox-logo';
import Link from '@/components/link';
import { LocalNotice } from '@/components/local-notice';
import { SignedIn } from '@/components/organizers/signed-in';
import { Button, buttonVariants } from '@/components/ui/button';
import { hasTestPeople, isSandbox } from '@/lib/env';
import type { Person } from '@/lib/organizers/api';
import { SECTION_PATH, ticketsPage } from '@/lib/organizers/copy';
import { SIGN_IN_PATH } from '@/lib/sign-in';
import { cn, pageWidth } from '@/lib/utils';

/** Of the public pages. `person` is who is signed in, if anybody is. */
export function SiteHeader({ person }: { person: Person | null }) {
  return (
    <>
      {isSandbox() && <LocalNotice />}
      <HeaderBar person={person} />
    </>
  );
}

function HeaderBar({ person }: { person: Person | null }) {
  return (
    <header data-sticky-header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur">
      <div className={cn(pageWidth, 'flex min-h-16 flex-wrap items-center justify-between gap-x-4')}>
        <Link
          href="/"
          aria-label="Libox, inicio"
          className="flex min-h-11 shrink-0 items-center rounded-md transition-opacity hover:opacity-80"
        >
          <LiboxLogo />
        </Link>
        {person ? (
          <PersonLinks person={person} />
        ) : hasTestPeople() ? (
          <Link href={SIGN_IN_PATH} className={buttonVariants({ variant: 'outline' })}>
            Ingresar
          </Link>
        ) : (
          <Button variant="outline" disabled title="Disponible próximamente">
            Ingresar
          </Button>
        )}
      </div>
    </header>
  );
}

/** The way back to what is theirs, for whoever came from there. */
function PersonLinks({ person: { name, staff } }: { person: Person }) {
  return (
    <SignedIn>
      {!staff && (
        <Link href={SECTION_PATH} className={cn(buttonVariants({ variant: 'ghost' }), 'hidden md:inline-flex')}>
          Organizadores
        </Link>
      )}
      <Link
        href={staff ? SECTION_PATH : ticketsPage()}
        className="group grid min-h-11 min-w-0 content-center rounded-md text-right text-caption"
      >
        <span className="max-w-28 justify-self-end truncate font-medium sm:max-w-60">{name}</span>{' '}
        <span className="font-medium text-primary underline-offset-4 group-hover:underline">
          {staff ? 'Organizadores' : 'Mis boletos'}
        </span>
      </Link>
    </SignedIn>
  );
}
