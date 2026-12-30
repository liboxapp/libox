import { FlaskConical } from 'lucide-react';

export function LocalNotice() {
  return (
    <p className="bg-navy py-2 text-caption text-white">
      <span className="mx-auto flex max-w-5xl items-start gap-2 px-4">
        <FlaskConical aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        Entorno local de prueba: datos ficticios y sin cifrar, identidad simulada.
      </span>
    </p>
  );
}
