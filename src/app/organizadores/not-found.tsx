import { BackToList } from '@/components/organizers/page-parts';

/* It says the same whether the organizer does not exist or belongs to somebody else. */
export default function OrganizerNotFound() {
  return (
    <div className="grid max-w-xl gap-3">
      <h1 className="text-3xl font-extrabold">No encontramos este organizador</h1>
      <p className="text-muted-foreground">
        No existe, o quien actúa no puede verlo. Cambia quién actúa o vuelve a la lista.
      </p>
      <BackToList />
    </div>
  );
}
