import { FlaskConical } from 'lucide-react';
import { isSandbox } from '@/lib/env';
import { cn } from '@/lib/utils';

/** In the sandbox it goes on the public pages too: a guest may take a raffle for a real one. */
export function LocalNotice({ className }: { className?: string }) {
  return (
    <p className="bg-navy py-2 text-caption text-white">
      <span className={cn('mx-auto flex max-w-5xl items-start gap-2 px-4', className)}>
        <FlaskConical aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {isSandbox()
          ? 'Entorno de pruebas: nada es real. No escribas datos de personas reales.'
          : 'Entorno local de prueba: datos ficticios y sin cifrar, identidad simulada.'}
      </span>
    </p>
  );
}
