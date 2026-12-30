import Link from 'next/link';
import { LiboxLogo } from '@/components/libox-logo';
import { Button, buttonVariants } from '@/components/ui/button';
import { isLocal } from '@/lib/env';
import { SIGN_IN_PATH } from '@/lib/sign-in';

export function SiteHeader() {
  return (
    <header data-sticky-header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4">
        <Link
          href="/"
          aria-label="Libox — inicio"
          className="flex min-h-11 items-center rounded-md transition-opacity hover:opacity-80"
        >
          <LiboxLogo />
        </Link>
        {isLocal() ? (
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
