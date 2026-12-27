import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

/*
 * The only typeface of the interface, served by Libox (L4 §2.3): nothing is asked of a third party.
 * It is the Latin subset of Manrope 4.505 (OFL, see the license next to it), one variable file for
 * the four weights. ExtraBold stays out of the range: it belongs to the wordmark, which is a drawing.
 */
const manrope = localFont({
  src: '../assets/fonts/manrope-latin.woff2',
  variable: '--font-manrope',
  weight: '400 700',
  display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
});

export const metadata: Metadata = {
  title: {
    default: 'Libox — Tu próxima oportunidad',
    template: '%s · Libox',
  },
  description:
    'Marketplace de rifas digitales con sorteos verificables. Participa por premios reales con organizadores verificados en el Perú.',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    /*
     * The class of the font must live on <html>, not <body>: `@theme inline` in globals.css reads
     * --font-manrope on :root, and a var() that is undefined where it is read makes the whole
     * property invalid, which then inherits down to every element.
     */
    <html lang="es-PE" className={manrope.variable}>
      <body className="antialiased">{children}</body>
    </html>
  );
}
