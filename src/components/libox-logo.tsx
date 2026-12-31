import { cn } from '@/lib/utils';

/*
 * PROVISIONAL brand asset — the "LB Opportunity Loop" isotype, retraced from
 * the frozen reference art in the brand standard
 * src/assets/LIBOX_Visual_Identity_Engineering_Standard_v1_0.pdf (VIES v1.0).
 *
 * VIES 3.1 is the acceptance test: the L must read as the primary structure
 * and the B must stay integrated — never a lone B, never a "13".
 *
 * Centerlines were measured off the frozen art and normalised to this 100x100
 * box (VIES 3.2 warns the 10X construction box is not the visible area, so the
 * box below is ours; the art is what the path reproduces):
 *   - Stroke 1 "L + lower lobe": stem, bottom-left corner (r 9.43), foot,
 *     then the lower lobe as an exact right-hand semicircle (r 16.29) that
 *     lands on the waist and runs left to a free cap.
 *   - Stroke 2 "upper lobe": top bar from a free cap, quarter arc (r 12.17),
 *     short vertical, quarter arc back into the waist — where the two strokes
 *     fuse into the "sola forma continua" of VIES 3.1.
 * The B lobes bulge right off an implied spine; the L stem carries the mark.
 * Round caps and joins (VIES 3.3).
 *
 * Gradient runs Signal Violet #8B5CF6 (top-left) -> Libox Purple #6D28D9
 * (bottom-right), sampled off the frozen art. VIES 6.4 describes it the other
 * way round; the standard's own precedence rule settles it — where a textual
 * description and the approved art disagree, the frozen art prevails. This is
 * the isotype only: the `--gradient-brand` UI token keeps its planned
 * 135deg Purple -> Violet direction, since no frozen art governs it.
 *
 * Replace with the official master SVG when the brand export package lands.
 * Do not deform, recolor, or change proportions (VIES 8, usos no permitidos).
 */
const ISOTYPE_PATH =
  'M16.23 19.14 V71.43 A9.43 9.43 0 0 0 25.66 80.86 H67.49 A16.29 16.29 0 0 0 67.49 48.28 H48.97 ' +
  'M43.49 20.52 H62.69 A12.17 12.17 0 0 1 74.86 32.69 V36.11 A12.17 12.17 0 0 1 62.69 48.28';

/*
 * VIES 4: the wordmark is Manrope ExtraBold, uppercase, tracking 0.25X. It is drawn and not written:
 * L4 §2.3 keeps that weight out of the interface, so the font we serve does not offer it. These are
 * the outlines of LIBOX at wght 800 with its kerning and 0.02em of tracking; the cap height is 100.
 */
const WORDMARK_PATH =
  'M11.1 100L11.1 0L30 0L30 82.4L73.1 82.4L73.1 100ZM89 100L89 0L107.9 0L107.9 100Z' +
  'M131.5 100L131.5 0L171.5 0Q182.2 0 188.8 4.3Q195.4 8.5 198.5 15Q201.5 21.5 201.5 28.1Q201.5 36.5 197.7 42Q194 47.6 187.4 49.4L187.4 46Q196.7 47.9 201.4 54.7Q206.1 61.4 206.1 69.7Q206.1 78.7 202.8 85.5Q199.5 92.3 192.8 96.1Q186 100 175.8 100Z' +
  'M150.7 82.2L173.9 82.2Q177.7 82.2 180.7 80.6Q183.7 79 185.4 76Q187.1 73.1 187.1 69Q187.1 65.5 185.6 62.7Q184.2 59.9 181.2 58.3Q178.3 56.7 173.9 56.7L150.7 56.7Z' +
  'M150.7 39L171.3 39Q174.4 39 176.9 37.9Q179.4 36.8 180.9 34.5Q182.4 32.2 182.4 28.5Q182.4 23.9 179.5 20.8Q176.7 17.6 171.3 17.6L150.7 17.6Z' +
  'M265.7 102.1Q250.7 102.1 239.8 95.6Q229 89 223.1 77.3Q217.2 65.6 217.2 50Q217.2 34.4 223.1 22.7Q229 11 239.8 4.4Q250.7 -2.1 265.7 -2.1Q280.7 -2.1 291.6 4.4Q302.4 11 308.3 22.7Q314.2 34.4 314.2 50Q314.2 65.6 308.3 77.3Q302.4 89 291.6 95.6Q280.7 102.1 265.7 102.1Z' +
  'M265.7 84.3Q275.2 84.4 281.5 80.2Q287.8 76 291 68.2Q294.2 60.4 294.2 50Q294.2 39.6 291 31.9Q287.8 24.3 281.5 20.1Q275.2 15.8 265.7 15.7Q256.2 15.6 249.9 19.8Q243.5 24 240.4 31.8Q237.2 39.6 237.2 50Q237.2 60.4 240.4 68.1Q243.5 75.7 249.9 79.9Q256.2 84.2 265.7 84.3Z' +
  'M315.6 100L349.2 49.4L316.5 0L339.7 0L361 33.3L381.9 0L405.3 0L372.6 49.4L406.1 100L382.9 100L361 65.6L338.9 100Z';

export function LiboxIsotype({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id="libox-brand-gradient"
          x1="0"
          y1="0"
          x2="100"
          y2="100"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#8B5CF6" />
          <stop offset="1" stopColor="#6D28D9" />
        </linearGradient>
      </defs>
      <path
        d={ISOTYPE_PATH}
        stroke="url(#libox-brand-gradient)"
        strokeWidth="12"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function LiboxLogo({
  variant = 'default',
  className,
}: {
  variant?: 'default' | 'inverse';
  className?: string;
}) {
  /*
   * Lockup (VIES 5) measured off the official horizontal lockup art: isotype
   * height : wordmark cap height = 1.9 : 1, optically centred, separation
   * ~0.3x the isotype height. Heads-up: the VIES 2.2 table instead states
   * 10X : 10X with a 1X gap — the frozen lockup art does not agree with its
   * own table, and the art is what we reproduce. Flagged for the brand owner.
   * `gap-1` reads tight in the markup because the isotype's 100x100 box already
   * carries its safe area, so the rendered gap lands on the art. Re-measure if
   * that padding ever changes. The cap height stops growing on a narrow screen where the
   * isotype does, because of `--spacing`: the proportion stays.
   */
  return (
    // The color goes here and not on the drawing: in high contrast an <svg> keeps a color of its own.
    <span className={cn('flex items-center gap-1', variant === 'inverse' ? 'text-white' : 'text-navy', className)}>
      <LiboxIsotype className="h-9 w-9 shrink-0" />
      <svg
        viewBox="0 0 410.3 100"
        role="img"
        aria-label="Libox"
        className="h-[min(0.9rem,4.5vw)] w-auto shrink-0 overflow-visible"
      >
        <path d={WORDMARK_PATH} fill="currentColor" fillRule="evenodd" />
      </svg>
    </span>
  );
}
