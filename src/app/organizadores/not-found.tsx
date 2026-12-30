import { BackToList } from '@/components/organizers/page-parts';

/* It says the same whether the organizer does not exist or belongs to somebody else. */
export default function OrganizerNotFound() {
  return (
    <div className="grid max-w-xl gap-3">
      <h1 className="text-h1">No encontramos este organizador</h1>
      <p className="text-secondary-foreground">
        No existe, o tu cuenta no puede verlo. Vuelve a la lista o entra con otra cuenta.
      </p>
      <BackToList />
    </div>
  );
}
