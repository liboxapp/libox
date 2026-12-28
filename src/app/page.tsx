import { BadgeCheck, ShieldCheck, Lock } from 'lucide-react';
import { Notice } from '@/components/organizers/form-parts';
import { Catalog, CatalogSection, PageLink } from '@/components/raffles/catalog';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { catalogPage } from '@/lib/organizers/copy';
import { fetchCatalog } from '@/lib/raffles/api';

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
  const found = await fetchCatalog(cursor);

  return (
    <div data-zone="attraction" className="flex min-h-dvh flex-col bg-background">
      <SiteHeader />
      <main className="grow">
        <section className="mx-auto w-full max-w-6xl px-4 pb-12 pt-14 text-center sm:pt-20">
          <h1 className="mx-auto max-w-2xl text-display tracking-tight">
            Tu próxima <span className="text-primary">oportunidad</span>.
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-secondary-foreground">
            Participa en sorteos digitales por premios reales, con sorteos
            verificables y organizadores verificados en el Perú.
          </p>
          <ul className="mx-auto mt-10 grid max-w-4xl grid-cols-1 gap-4 text-left sm:grid-cols-3">
            {TRUST_SEALS.map((seal) => (
              <li
                key={seal.title}
                className="rounded-lg border border-border bg-card p-4 shadow-card"
              >
                <seal.icon aria-hidden="true" className="h-6 w-6 text-primary" />
                <h2 className="mt-2 text-h3">{seal.title}</h2>
                <p className="mt-1 text-caption text-secondary-foreground">{seal.text}</p>
              </li>
            ))}
          </ul>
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
      </main>
      <SiteFooter />
    </div>
  );
}
