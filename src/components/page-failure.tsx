import { Notice } from '@/components/organizers/form-parts';
import { Button } from '@/components/ui/button';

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
