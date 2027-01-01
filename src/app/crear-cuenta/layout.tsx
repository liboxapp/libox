import type { Metadata } from 'next';
import { AccessPage } from '@/components/sign-in/access-page';
import { refuseOutsideLocal } from '@/lib/organizers/local';

export const metadata: Metadata = { title: 'Crear cuenta', robots: { index: false } };

/* The environment and the documents in force are read on every request, never during the build. */
export const dynamic = 'force-dynamic';

export default async function SignUpLayout({ children }: LayoutProps<'/crear-cuenta'>) {
  await refuseOutsideLocal();
  return <AccessPage>{children}</AccessPage>;
}
