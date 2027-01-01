import type { ReactNode } from 'react';
import { LiboxLogo } from '@/components/libox-logo';
import Link from '@/components/link';
import { LocalNotice } from '@/components/local-notice';
import { cn, pageWidth } from '@/lib/utils';

/** Around the pages to sign in and to sign up. Only the logo leads out of them. */
export function AccessPage({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <LocalNotice />
      <header className="border-b border-border bg-card">
        <div className={cn(pageWidth, 'flex py-2.5')}>
          <Link
            href="/"
            aria-label="Libox, inicio"
            className="flex min-h-11 items-center rounded-md transition-opacity hover:opacity-80 active:opacity-60"
          >
            <LiboxLogo />
          </Link>
        </div>
      </header>
      <main className={cn(pageWidth, 'flex-1 py-6 sm:py-10')}>{children}</main>
    </div>
  );
}
