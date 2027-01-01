import { BadgeCheck, ShieldCheck, Lock } from 'lucide-react';
import { Notice } from '@/components/organizers/form-parts';
import { Catalog, CatalogSection, PageLink } from '@/components/raffles/catalog';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { catalogPage } from '@/lib/organizers/copy';
import { visitor } from '@/lib/organizers/local';
import { fetchCatalog } from '@/lib/raffles/api';
import { cn, pageWidth } from '@/lib/utils';

const TRUST_SEALS = [
  {
    icon: ShieldCheck,
    title: 'Sorteos verificables',
    text: 'Cada sorteo genera una prueba criptográfica que cualquiera puede auditar.',
  },
  {
    icon: BadgeCheck,
    title: 'Organizadores con RUC',
    text: 'Solo personas y empresas verificadas con RUC activo pueden crear sorteos.',
  },
  {
    icon: Lock,
    title: 'Pagos protegidos',
    text: 'Tu dinero se procesa con pasarelas reguladas y protocolos seguros.',
  },
];

export default async function HomePage({ searchParams }: PageProps<'/'>) {
  const { desde } = await searchParams;
  const cursor = typeof desde === 'string' ? desde : undefined;
  const [found, person] = await Promise.all([fetchCatalog(cursor), visitor()]);

  return (
    <div data-zone="attraction" className="flex min-h-dvh flex-col bg-background">
      <SiteHeader person={person} />
      {/* On a phone, what is for sale comes before the seals: with them first, no raffle was on the screen. */}
      <main className="flex grow flex-col">
        <section className={cn(pageWidth, 'py-10 text-center sm:-order-2 sm:pt-20')}>
          <h1 className="mx-auto max-w-2xl text-display tracking-tight">
            Tu próxima <span className="text-primary">oportunidad</span>.
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-secondary-foreground">
            Participa en sorteos digitales por premios reales, con sorteos
            verificables y organizadores verificados en el Perú.
          </p>
        </section>
        {found.ok ? (
          <Catalog raffles={found.data.items} next={found.data.next_cursor} isFirst={cursor === undefined} />
        ) : (
          <CatalogSection>
            <Notice>{found.message}</Notice>
            {cursor !== undefined && (
              <nav aria-label="Más sorteos" className="mt-6">
                <PageLink href={catalogPage()}>Ver desde el principio</PageLink>
              </nav>
            )}
          </CatalogSection>
        )}
        <section aria-label="Por qué Libox" className={cn(pageWidth, 'pt-12 sm:-order-1 sm:pt-0 sm:pb-12')}>
          <ul className="mx-auto grid max-w-4xl grid-cols-1 gap-4 sm:grid-cols-3">
            {TRUST_SEALS.map((seal) => (
              <li key={seal.title} className="rounded-lg border border-border bg-card p-4 shadow-card">
                <seal.icon aria-hidden="true" className="h-6 w-6 text-primary" />
                <h2 className="mt-2 text-h3">{seal.title}</h2>
                <p className="mt-1 text-caption text-secondary-foreground">{seal.text}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
