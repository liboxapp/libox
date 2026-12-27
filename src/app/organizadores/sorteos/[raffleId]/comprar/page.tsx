import type { Metadata } from 'next';
import { BackLink, ServiceFailure } from '@/components/organizers/page-parts';
import { KeepForSale, TabPurchase } from '@/components/raffles/for-sale';
import { TurnOf } from '@/components/raffles/step-parts';
import { rafflePage } from '@/lib/organizers/copy';
import { currentPerson } from '@/lib/organizers/local';
import { fetchManagement } from '@/lib/raffles/api';
import { forSale } from '@/lib/raffles/raffle';

export const metadata: Metadata = { title: 'Comprar boletos' };

/** Whoever can read the raffle manages it, and may not buy. A buyer goes on with what the tab knows. */
export default async function PurchasePage({ params }: PageProps<'/organizadores/sorteos/[raffleId]/comprar'>) {
  const { raffleId } = await params;
  const current = await currentPerson();
  if (!current.ok) return <ServiceFailure message={current.message} />;
  const { person, people } = current.data;
  const found = await fetchManagement(person.id, raffleId);
  if (!found.ok) {
    if (found.status === 404) return <TabPurchase key={person.id} id={raffleId} person={person} />;
    return <ServiceFailure message={found.message} />;
  }
  const raffle = found.data;
  const isOnSale = raffle.status === 'ACTIVE';
  const refusal = person.staff
    ? 'El personal de Libox no puede comprar boletos.'
    : 'No puedes comprar boletos de tu propio sorteo.';

  return (
    <div className="grid max-w-2xl gap-8">
      <div className="grid gap-2">
        <BackLink href={rafflePage(raffleId)}>{raffle.title}</BackLink>
        <h1 className="text-3xl font-extrabold">Comprar boletos</h1>
        <p className="text-muted-foreground">{isOnSale ? refusal : 'Este sorteo no vende boletos ahora.'}</p>
      </div>
      {raffle.published_at && <KeepForSale raffle={forSale(raffle)} />}
      {isOnSale && <TurnOf person={people.find(({ role }) => role === 'Compradora')} />}
    </div>
  );
}
