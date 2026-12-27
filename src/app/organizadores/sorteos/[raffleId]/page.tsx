import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BackLink, ServiceFailure } from '@/components/organizers/page-parts';
import { StatusBadge } from '@/components/organizers/status-badge';
import { KeepForSale } from '@/components/raffles/for-sale';
import { RafflePath } from '@/components/raffles/raffle-path';
import { RaffleAccounts } from '@/components/raffles/ticket';
import { buttonVariants } from '@/components/ui/button';
import { organizerRaffles, purchasePage, raffleStatusCopy } from '@/lib/organizers/copy';
import { currentPerson } from '@/lib/organizers/local';
import { fetchMissing, fetchRaffle } from '@/lib/raffles/api';
import { forSale, isSelling, TITLE_AFFIDAVIT } from '@/lib/raffles/raffle';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Sorteo' };

export default async function RafflePage({ params }: PageProps<'/organizadores/sorteos/[raffleId]'>) {
  const { raffleId } = await params;
  const current = await currentPerson();
  if (!current.ok) return <ServiceFailure message={current.message} />;
  const { person, people } = current.data;
  const found = await fetchRaffle(person.id, raffleId);
  if (!found.ok) {
    if (found.status === 404) notFound();
    return <ServiceFailure message={found.message} />;
  }
  const raffle = found.data;
  // Only the owner may read what is left for them to accept.
  const isMissing = !person.staff && !raffle.affidavit_accepted && !raffle.published_at;
  const missing = isMissing ? await fetchMissing(person.id, 'PUBLISH_RAFFLE', raffleId) : null;
  const affidavit = missing?.ok ? missing.data.find(({ document_code }) => document_code === TITLE_AFFIDAVIT) : missing?.message;

  return (
    <div className="grid gap-8">
      <div className="grid justify-items-start gap-2">
        <BackLink href={organizerRaffles(raffle.client_id)}>Sorteos del organizador</BackLink>
        <h1 className="text-3xl font-extrabold wrap-anywhere">{raffle.title}</h1>
        <StatusBadge status={raffleStatusCopy(raffle.status)} testId="raffle-status" />
      </div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-14">
        <div className="grid content-start gap-8">
          {/* The key: what was said to one person is not for the next. */}
          <RafflePath key={person.id} raffle={raffle} person={person} people={people} affidavit={affidavit} />
          {raffle.published_at && <KeepForSale raffle={forSale(raffle)} />}
          {isSelling(raffle, new Date()) && (
            <Link
              href={purchasePage(raffle.raffle_id)}
              className={cn(buttonVariants(), 'w-full sm:ml-12 sm:w-auto sm:justify-self-start')}
            >
              Comprar boletos
            </Link>
          )}
        </div>
        <div className="lg:sticky lg:top-10 lg:self-start">
          <RaffleAccounts raffle={raffle} />
        </div>
      </div>
    </div>
  );
}
