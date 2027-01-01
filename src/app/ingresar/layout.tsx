import type { Metadata } from 'next';
import { LiboxLogo } from '@/components/libox-logo';
import Link from '@/components/link';
import { LocalNotice } from '@/components/local-notice';
import { refuseOutsideLocal } from '@/lib/organizers/local';
import { cn, pageWidth } from '@/lib/utils';

export const metadata: Metadata = { title: 'Ingresar', robots: { index: false } };

/* The environment and the session are read on every request, never during the build. */
export const dynamic = 'force-dynamic';

export default async function SignInLayout({ children }: LayoutProps<'/ingresar'>) {
  await refuseOutsideLocal();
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
