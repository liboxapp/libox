import { BackToList } from '@/components/organizers/page-parts';

/* It says the same whether the raffle does not exist or belongs to somebody else. */
export default function RaffleNotFound() {
  return (
    <div className="grid max-w-xl gap-3">
      <h1 className="text-3xl font-extrabold">No encontramos este sorteo</h1>
      <p className="text-muted-foreground">
        No existe, o quien actúa no puede verlo. Cambia quién actúa o vuelve a la lista.
      </p>
      <BackToList />
    </div>
  );
}
