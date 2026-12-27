import type { Metadata } from 'next';
import { ServiceFailure } from '@/components/organizers/page-parts';
import { PurchaseView } from '@/components/raffles/raffle-view';
import { currentPerson } from '@/lib/organizers/local';

export const metadata: Metadata = { title: 'Comprar boletos' };

export default async function PurchasePage({ params }: PageProps<'/organizadores/sorteos/[raffleId]/comprar'>) {
  const { raffleId } = await params;
  const current = await currentPerson();
  if (!current.ok) return <ServiceFailure message={current.message} />;
  return <PurchaseView id={raffleId} {...current.data} />;
}
