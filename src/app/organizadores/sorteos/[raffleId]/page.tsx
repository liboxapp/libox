import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Notice } from '@/components/organizers/form-parts';
import { BackLink, ServiceFailure } from '@/components/organizers/page-parts';
import { StatusBadge } from '@/components/organizers/status-badge';
import { RafflePath } from '@/components/raffles/raffle-path';
import { RaffleSale } from '@/components/raffles/raffle-sale';
import { RaffleAccounts } from '@/components/raffles/ticket';
import { organizerRaffles, raffleStatusCopy } from '@/lib/organizers/copy';
import { currentPerson } from '@/lib/organizers/local';
import { fetchMissing, fetchPublished, fetchRaffle } from '@/lib/raffles/api';
import { shownStatus, TITLE_AFFIDAVIT } from '@/lib/raffles/raffle';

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
  // How the sale goes is public, and the hour to close counts the pauses there.
  const published = raffle.published_at ? await fetchPublished(raffleId) : null;
  const now = new Date();

  return (
    <div className="grid gap-8">
      <div className="grid justify-items-start gap-2">
        <BackLink href={organizerRaffles(raffle.client_id)}>Sorteos del organizador</BackLink>
        <h1 className="text-h1 wrap-anywhere">{raffle.title}</h1>
        <StatusBadge status={raffleStatusCopy(published?.ok ? shownStatus(published.data, now) : raffle.status)} testId="raffle-status" />
      </div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-14">
        <div className="grid content-start gap-8">
          {published?.ok && <RaffleSale raffle={published.data} now={now} />}
          {published && !published.ok && <Notice>{`No pudimos leer cómo va la venta. ${published.message}`}</Notice>}
          {/* The key: what was said to one person is not for the next. */}
          <RafflePath key={person.id} raffle={raffle} person={person} people={people} affidavit={affidavit} />
        </div>
        <div className="lg:sticky lg:top-10 lg:self-start">
          <RaffleAccounts raffle={raffle} />
        </div>
      </div>
    </div>
  );
}
