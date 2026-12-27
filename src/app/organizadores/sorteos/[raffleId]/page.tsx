import type { Metadata } from 'next';
import { ServiceFailure } from '@/components/organizers/page-parts';
import { RaffleView } from '@/components/raffles/raffle-view';
import { currentPerson } from '@/lib/organizers/local';

export const metadata: Metadata = { title: 'Sorteo' };

export default async function RafflePage({ params }: PageProps<'/organizadores/sorteos/[raffleId]'>) {
  const { raffleId } = await params;
  const current = await currentPerson();
  if (!current.ok) return <ServiceFailure message={current.message} />;
  return <RaffleView id={raffleId} {...current.data} />;
}
