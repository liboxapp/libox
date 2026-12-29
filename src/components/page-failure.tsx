import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Notice } from '@/components/organizers/form-parts';
import { Button, buttonVariants } from '@/components/ui/button';
import { catalogPage } from '@/lib/organizers/copy';
import { cn } from '@/lib/utils';

/** What each `error.tsx` is given. The message of the error is for the log. */
export type PageError = { error: Error & { digest?: string }; retry: () => void };

/** A page that broke where nobody expected it. Also a form of which no answer came, so nobody knows if it was done. */
export function PageFailure({ retry }: Pick<PageError, 'retry'>) {
  return (
    <div className="grid max-w-xl justify-items-start gap-4">
      <h1 className="text-h1">Algo falló en esta página</h1>
      <Notice>Vuelve a cargarla. Si acabas de enviar algo, puede que ya esté hecho: compruébalo antes de repetirlo.</Notice>
      <Button onClick={() => retry()} className="w-full sm:w-auto">
        Volver a cargar
      </Button>
    </div>
  );
}

/**
 * To the raffles on sale, for a page without a header. Next.js keeps the error until the path changes, so where the
 * catalog is what broke, the link has to ask for it again too.
 */
export function WayOut({ retry }: Pick<PageError, 'retry'>) {
  const isCatalog = usePathname() === '/';
  return (
    <Link
      href={catalogPage()}
      onClick={() => isCatalog && retry()}
      className={cn(buttonVariants({ variant: 'outline' }), 'w-full sm:w-auto sm:justify-self-start')}
    >
      Ver los sorteos
    </Link>
  );
}
