import type { Metadata } from 'next';
import { AccessPage } from '@/components/sign-in/access-page';
import { refuseOutsideLocal } from '@/lib/organizers/local';

export const metadata: Metadata = { title: 'Ingresar', robots: { index: false } };

/* The environment and the session are read on every request, never during the build. */
export const dynamic = 'force-dynamic';

export default async function SignInLayout({ children }: LayoutProps<'/ingresar'>) {
  await refuseOutsideLocal();
  return <AccessPage>{children}</AccessPage>;
}
