import type { Metadata } from 'next';
import Link from 'next/link';
import { LiboxLogo } from '@/components/libox-logo';
import { LocalNotice } from '@/components/local-notice';
import { refuseOutsideLocal } from '@/lib/organizers/local';

export const metadata: Metadata = { title: 'Ingresar', robots: { index: false } };

/* The environment and the session are read on every request, never during the build. */
export const dynamic = 'force-dynamic';

export default async function SignInLayout({ children }: LayoutProps<'/ingresar'>) {
  await refuseOutsideLocal();
  return (
    <div className="flex min-h-dvh flex-col">
      <LocalNotice />
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-5xl px-4 py-2.5">
          <Link
            href="/"
            aria-label="Libox, inicio"
            className="flex min-h-11 items-center rounded-md transition-opacity hover:opacity-80 active:opacity-60"
          >
            <LiboxLogo />
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-10">{children}</main>
    </div>
  );
}
