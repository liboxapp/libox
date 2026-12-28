/** Always with its figures: the bar alone would not say how many are left (L4 §5.3). */
export function TicketsSold({ sold, total }: { sold: number; total: number }) {
  const count = (tickets: number) => tickets.toLocaleString('es-PE');
  return (
    <div className="grid gap-1.5">
      <p className="text-caption tabular-nums">
        {count(sold)} de {count(total)} boletos vendidos
      </p>
      <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-pool-track forced-color-adjust-none">
        <div className="h-full origin-left rounded-full bg-primary" style={{ transform: `scaleX(${sold / total})` }} />
      </div>
    </div>
  );
}
