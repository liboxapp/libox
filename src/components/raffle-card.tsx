import Link from 'next/link';
import { Countdown } from '@/components/countdown';
import { PrizeArt } from '@/components/prize-art';
import { RaffleProgress } from '@/components/raffle-progress';
import { Badge } from '@/components/ui/badge';
import { formatPEN } from '@/lib/format';
import { CATEGORY_LABELS, getRaffleBadge, type BadgeTone, type Raffle } from '@/lib/raffle';
import { ChevronRight, Timer } from 'lucide-react';

/*
 * The pairs of L4 §2.2, each measured as text on its own background. The chip is light on the violet
 * art, so it needs no ring to stand out.
 */
const TONE_CLASSES: Record<BadgeTone, string> = {
  success: 'bg-success-bg text-success',
  warning: 'bg-warning-bg text-warning',
  closed: 'bg-held-bg text-held',
};

export function RaffleCard({ raffle }: { raffle: Raffle }) {
  const badge = getRaffleBadge(raffle, new Date());
  return (
    <Link
      href={`/rifas/${raffle.slug}`}
      className="group block h-full rounded-lg"
    >
      <article
        className="flex h-full flex-col overflow-hidden rounded-lg border border-border bg-card shadow-card transition group-hover:-translate-y-1 group-hover:shadow-hover group-active:translate-y-0"
      >
        <div className="relative">
          <PrizeArt category={raffle.category} size="card" />
          <div className="absolute left-3 top-3 flex gap-2">
            <Badge variant="secondary">{CATEGORY_LABELS[raffle.category]}</Badge>
            <Badge className={TONE_CLASSES[badge.tone]}>
              {badge.label}
            </Badge>
          </div>
        </div>
        <div className="flex grow flex-col gap-3 p-4">
          <h3 className="line-clamp-2 text-h3">{raffle.title}</h3>
          <div className="mt-auto flex items-baseline justify-between">
            <p className="text-caption text-muted-foreground">Precio por ticket</p>
            <p className="text-money tabular-nums text-primary">
              {formatPEN(raffle.ticketPriceCents)}
            </p>
          </div>
          <RaffleProgress sold={raffle.soldTickets} total={raffle.totalTickets} />
          <div className="flex items-center justify-between pt-1">
            <span className="flex items-center gap-1.5 text-caption text-muted-foreground">
              <Timer aria-hidden="true" className="h-4 w-4" />
              <Countdown endsAt={raffle.endsAt} />
            </span>
            <span className="flex items-center gap-0.5 text-caption font-semibold text-primary transition-transform group-hover:translate-x-0.5">
              Ver rifa
              <ChevronRight aria-hidden="true" className="size-4" />
            </span>
          </div>
        </div>
      </article>
    </Link>
  );
}
