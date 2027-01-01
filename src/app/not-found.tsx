import Link from '@/components/link';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-h1">Página no encontrada</h1>
      <p className="max-w-md text-secondary-foreground">
        Lo que buscas no existe o ya no está disponible.
      </p>
      <Link href="/#sorteos" className={cn(buttonVariants({ size: 'default' }))}>
        Ver los sorteos
      </Link>
    </main>
  );
}
