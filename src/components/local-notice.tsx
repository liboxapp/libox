import { FlaskConical } from 'lucide-react';
import { isSandbox } from '@/lib/env';
import { cn, pageWidth } from '@/lib/utils';

/** In the sandbox it goes on the public pages too: a guest may take a raffle for a real one. */
export function LocalNotice() {
  return (
    <p className="bg-navy py-2 text-caption text-white">
      <span className={cn(pageWidth, 'flex items-start gap-2')}>
        <FlaskConical aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {isSandbox()
          ? 'Entorno de pruebas: nada es real. No escribas datos de personas reales.'
          : 'Entorno local de prueba: los datos son ficticios, y la identidad, simulada.'}
      </span>
    </p>
  );
}
