import { BackToList } from '@/components/organizers/page-parts';

/* It says the same whether the raffle does not exist or belongs to somebody else. */
export default function RaffleNotFound() {
  return (
    <div className="grid max-w-xl gap-3">
      <h1 className="text-h1">No encontramos este sorteo</h1>
      <p className="text-secondary-foreground">
        No existe, o tu cuenta no puede verlo. Vuelve a la lista o entra con otra cuenta.
      </p>
      <BackToList />
    </div>
  );
}
