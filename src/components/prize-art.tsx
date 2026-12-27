import {
  Banknote,
  Car,
  Laptop,
  Plane,
  Sofa,
  type LucideIcon,
} from 'lucide-react';
import { CATEGORY_LABELS, type RaffleCategory } from '@/lib/raffle';
import { cn } from '@/lib/utils';

/*
 * Local prize illustrations — no stock photography, no external requests.
 * Each category gets its own cut of the brand gradient so a catalogue of
 * cards reads as one family while still being told apart at a glance.
 * Every end of a ramp is a value of the design system.
 */
const CATEGORY_ART: Record<RaffleCategory, { icon: LucideIcon; ramp: string }> = {
  tecnologia: { icon: Laptop, ramp: 'var(--gradient-brand)' },
  vehiculos: { icon: Car, ramp: 'var(--gradient-hero)' },
  viajes: { icon: Plane, ramp: 'linear-gradient(135deg, var(--state-brand-text), var(--brand-violet))' },
  hogar: { icon: Sofa, ramp: 'linear-gradient(135deg, var(--brand-violet), var(--brand-purple))' },
  efectivo: { icon: Banknote, ramp: 'linear-gradient(135deg, var(--brand-navy), var(--brand-purple))' },
};

export function PrizeArt({
  category,
  size = 'card',
  className,
}: {
  category: RaffleCategory;
  size?: 'card' | 'hero';
  className?: string;
}) {
  const art = CATEGORY_ART[category];
  const Icon = art.icon;
  return (
    <div
      role="img"
      aria-label={`Ilustración de la categoría ${CATEGORY_LABELS[category]}`}
      className={cn(
        'relative flex items-center justify-center overflow-hidden forced-color-adjust-none',
        size === 'card' ? 'aspect-[16/10]' : 'aspect-[16/9] rounded-xl',
        className,
      )}
      style={{ background: art.ramp }}
    >
      {/*
       * Brand echo: the isotype's lower lobe — the "opportunity loop" — as an
       * exact semicircle bleeding off the top and bottom edges, so no stroke
       * cap ever reads as a stray blob. Echoes the mark's rounded arc language,
       * so a prize tile is recognisably Libox without repeating the logo.
       */}
      <svg
        viewBox="0 0 160 100"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        fill="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <path
          d="M78 -12 A62 62 0 0 1 78 112"
          className="stroke-white"
          strokeOpacity="0.08"
          strokeWidth="16"
        />
      </svg>
      <Icon
        aria-hidden="true"
        className={cn('relative text-white/85', size === 'card' ? 'h-14 w-14' : 'h-24 w-24')}
        strokeWidth={1.5}
      />
    </div>
  );
}
