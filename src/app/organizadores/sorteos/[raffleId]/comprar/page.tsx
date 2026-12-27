import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BackLink, BackToList, ServiceFailure } from '@/components/organizers/page-parts';
import { KeepForSale } from '@/components/raffles/for-sale';
import { PurchasePath } from '@/components/raffles/purchase-path';
import { TurnOf } from '@/components/raffles/step-parts';
import type { Person } from '@/lib/organizers/api';
import { rafflePage } from '@/lib/organizers/copy';
import { currentPerson } from '@/lib/organizers/local';
import { fetchManagement, fetchMissing, fetchOrders, fetchPublished } from '@/lib/raffles/api';
import { forSale, isSelling } from '@/lib/raffles/raffle';

export const metadata: Metadata = { title: 'Comprar boletos' };

const NOT_ON_SALE = 'Este sorteo no vende boletos ahora.';

/** Whoever manages the raffle may not buy. */
export default async function PurchasePage({ params }: PageProps<'/organizadores/sorteos/[raffleId]/comprar'>) {
  const { raffleId } = await params;
  const current = await currentPerson();
  if (!current.ok) return <ServiceFailure message={current.message} />;
  const { person, people } = current.data;
  const found = await fetchManagement(person.id, raffleId);
  if (!found.ok) {
    if (found.status === 404) return <Purchase raffleId={raffleId} person={person} />;
    return <ServiceFailure message={found.message} />;
  }
  const raffle = found.data;
  const isOnSale = isSelling(raffle, new Date());
  const refusal = person.staff
    ? 'El personal de Libox no puede comprar boletos.'
    : 'No puedes comprar boletos de tu propio sorteo.';

  return (
    <div className="grid max-w-2xl gap-8">
      <div className="grid gap-2">
        <BackLink href={rafflePage(raffleId)}>{raffle.title}</BackLink>
        <h1 className="text-3xl font-extrabold">Comprar boletos</h1>
        <p className="text-muted-foreground">{isOnSale ? refusal : NOT_ON_SALE}</p>
      </div>
      {raffle.published_at && <KeepForSale raffle={forSale(raffle)} />}
      {isOnSale && <TurnOf person={people.find(({ role }) => role === 'Compradora')} />}
    </div>
  );
}

/** Without knowing what was already bought nothing is offered. Without the documents, only what was reserved. */
async function Purchase({ raffleId, person }: { raffleId: string; person: Person }) {
  const [raffle, orders, missing] = await Promise.all([
    fetchPublished(raffleId),
    fetchOrders(person.id, raffleId),
    fetchMissing(person.id, 'PURCHASE', raffleId),
  ]);
  if (!raffle.ok) {
    if (raffle.status === 404) notFound();
    return <ServiceFailure message={raffle.message} />;
  }
  if (!orders.ok) return <ServiceFailure message={orders.message} />;
  const { title, status } = raffle.data;
  const isOnSale = isSelling(raffle.data, new Date());

  return (
    <div className="grid max-w-2xl gap-8">
      <div className="grid gap-2">
        <BackToList />
        <h1 className="text-3xl font-extrabold">Comprar boletos</h1>
        <p className="wrap-anywhere text-muted-foreground">{title}</p>
        {!isOnSale && <p className="text-muted-foreground">{NOT_ON_SALE}</p>}
      </div>
      <KeepForSale raffle={{ raffle_id: raffleId, title, status }} buyer={person.id} />
      <PurchasePath
        raffle={raffle.data}
        person={person}
        orders={orders.data}
        documents={missing.ok ? missing.data : missing.message}
        isOnSale={isOnSale}
      />
    </div>
  );
}
