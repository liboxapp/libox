import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BackLink, ServiceFailure } from '@/components/organizers/page-parts';
import { PurchasePath } from '@/components/raffles/purchase-path';
import { TurnOf } from '@/components/raffles/step-parts';
import type { Person } from '@/lib/organizers/api';
import { publicPage, rafflePage } from '@/lib/organizers/copy';
import { currentPerson } from '@/lib/organizers/local';
import { fetchManagement, fetchMissing, fetchOrders, fetchPublished } from '@/lib/raffles/api';
import { whyNotForSale } from '@/lib/raffles/raffle';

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
  // The sale is read where anybody reads it: the hour to close counts the pauses there.
  const published = raffle.published_at ? await fetchPublished(raffleId) : null;
  const notForSale = published?.ok ? whyNotForSale(published.data, new Date()) : null;
  const refusal = person.staff
    ? 'El personal de Libox no puede comprar boletos.'
    : 'No puedes comprar boletos de tu propio sorteo.';

  return (
    <div className="grid max-w-2xl gap-8">
      <div className="grid gap-2">
        <BackLink href={rafflePage(raffleId)}>{raffle.title}</BackLink>
        <h1 className="text-h1">Comprar boletos</h1>
        <p className="text-secondary-foreground">{published ? refusal : NOT_ON_SALE}</p>
        {notForSale && <p className="text-secondary-foreground">{notForSale}</p>}
      </div>
      {published?.ok && !notForSale && <TurnOf person={people.find(({ role }) => role === 'Compradora')} />}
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
  const { title, slug, prize } = raffle.data;
  const now = new Date();
  const notForSale = whyNotForSale(raffle.data, now);

  return (
    <div className="grid max-w-2xl gap-8">
      <div className="grid gap-2">
        <BackLink href={publicPage(slug)}>{title}</BackLink>
        <h1 className="text-h1">Comprar boletos</h1>
        {prize && <p className="wrap-anywhere">Premio: {prize.title}</p>}
        {notForSale && <p className="text-secondary-foreground">{notForSale}</p>}
      </div>
      <PurchasePath
        raffle={raffle.data}
        person={person}
        orders={orders.data}
        documents={missing.ok ? missing.data : missing.message}
        now={now.toISOString()}
      />
    </div>
  );
}
