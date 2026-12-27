'use client';

import { useActionState, useId, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { createRaffle } from '@/app/organizadores/actions';
import type { CreatedRaffle } from '@/lib/organizers/api';
import { solesOf, type DraftFields } from '@/lib/organizers/raffle-draft';
import { cn } from '@/lib/utils';
import { controlClass, Field, Notice, SubmitButton } from './form-parts';
import { ShownActorField } from './shown-actor';

/** Once the raffle exists, its accounts take the place of the form: they cannot be read again. */
export function RaffleForm({ organizer, saleEnd }: { organizer: string; saleEnd: string }) {
  const [state, action] = useActionState(createRaffle, null);
  if (state && 'created' in state) return <RaffleAccounts raffle={state.created} />;
  const typed: Partial<DraftFields> = state?.typed ?? {};

  return (
    <form action={action} className="grid gap-8 rounded-lg bg-card p-5 shadow-(--shadow-card) sm:p-6">
      <ShownActorField />
      <input type="hidden" name="organizer" value={organizer} />

      <Group title="El premio">
        <TextField
          name="prize_title"
          label="Nombre del premio"
          hint="Por ahora, solo artículos nuevos."
          defaultValue={typed.prize_title}
        />
        <Money
          name="prize_value"
          label="Valor del premio"
          hint="Hoy solo se aprueban premios de hasta S/ 1,000."
          defaultValue={typed.prize_value}
        />
        <Choice
          name="regime"
          label="¿Ya tienes el premio?"
          defaultValue={typed.regime ?? 'EXISTENTE'}
          options={[
            ['EXISTENTE', 'Sí, ya lo tengo'],
            ['PRODUCIBLE', 'No, lo consigo después'],
          ]}
        />
        <TextField
          name="prize_description"
          label="Descripción del premio (opcional)"
          defaultValue={typed.prize_description}
          multiline
        />
      </Group>

      <Group title="El sorteo">
        <TextField name="title" label="Título del sorteo" defaultValue={typed.title} />
        <TextField
          name="slug"
          label="Dirección del sorteo (opcional)"
          hint="Minúsculas, números y guiones. Si la dejas vacía, sale del título."
          defaultValue={typed.slug}
        />
        <TextField
          name="ends_at"
          type="datetime-local"
          label="Fin de la venta"
          hint="Hora de Lima. Entre un día y 30 días, contados desde que se publica."
          defaultValue={typed.ends_at ?? saleEnd}
          className="h-11 sm:w-64"
        />
        <Choice
          name="unclaimed_route"
          label="Si nadie reclama el premio"
          defaultValue={typed.unclaimed_route ?? 'CANCEL'}
          options={[
            ['CANCEL', 'El sorteo se cancela'],
            ['REDRAW', 'Se sortea otra vez'],
          ]}
        />
      </Group>

      <Group title="El dinero">
        <Money
          name="target_net"
          label="Lo que quieres recibir"
          hint="Al menos, el valor del premio. Si es mucho más, no se podrá publicar. La comisión de Libox se suma aparte."
          defaultValue={typed.target_net}
        />
        <Money name="ticket_price" label="Precio del boleto" defaultValue={typed.ticket_price} />
      </Group>

      <div className="grid gap-5">
        {state && <Notice>{state.message}</Notice>}
        <SubmitButton>Crear sorteo</SubmitButton>
      </div>
    </form>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-5">
      <legend className="mb-4 text-lg font-bold">{title}</legend>
      {children}
    </fieldset>
  );
}

type ControlProps = { name: keyof DraftFields; label: string; hint?: string; defaultValue?: string };

function TextField({
  label,
  hint,
  multiline = false,
  type = 'text',
  className,
  ...control
}: ControlProps & { multiline?: boolean; type?: string; className?: string }) {
  const id = useId();
  const shared = { id, 'aria-describedby': hint && `${id}-hint`, ...control };
  return (
    <Field id={id} label={label} hint={hint}>
      {multiline ? (
        <textarea {...shared} rows={3} className={cn(controlClass, 'block resize-y')} />
      ) : (
        <input {...shared} type={type} autoComplete="off" className={cn(controlClass, className)} />
      )}
    </Field>
  );
}

function Money({ label, hint, ...control }: ControlProps) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint}>
      <div className="relative sm:w-52">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
        >
          S/
        </span>
        <input
          {...control}
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-describedby={hint && `${id}-hint`}
          className={cn(controlClass, 'pl-10 tabular-nums')}
        />
      </div>
    </Field>
  );
}

function Choice({ label, hint, options, defaultValue, name }: ControlProps & { options: [string, string][] }) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint}>
      <div className="relative">
        <select
          // React resets the form after sending it, and a select would go back to its first default.
          key={defaultValue}
          id={id}
          name={name}
          defaultValue={defaultValue}
          className={cn(controlClass, 'appearance-none pr-10')}
        >
          {options.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
      </div>
    </Field>
  );
}

/**
 * The accounts as the database worked them out, on a ticket: the stub has what identifies it. They
 * are the ones of collecting what the organizer asked for. The raffle can go on with less, and
 * selling every ticket can bring more, as tickets are rounded up.
 */
function RaffleAccounts({ raffle }: { raffle: CreatedRaffle }) {
  return (
    <div className="grid gap-5">
      <Notice ok>Creaste el sorteo.</Notice>
      <section
        aria-label="Cuentas del sorteo"
        className="grid rounded-lg bg-card shadow-(--shadow-card) sm:grid-cols-[minmax(0,1fr)_15rem]"
      >
        <div className="grid content-start gap-5 p-5 sm:p-6">
          <h2 className="text-xl font-bold wrap-anywhere">{raffle.title}</h2>
          <dl data-testid="raffle-accounts" className="grid gap-3">
            <Amount label="Recaudación que hace falta">{solesOf(raffle.gross_required)}</Amount>
            <Amount label="Comisión de Libox">{solesOf(raffle.libox_fee)}</Amount>
            <Amount label="Con esa recaudación recibes" strong>
              {solesOf(raffle.client_net)}
            </Amount>
          </dl>
          <p className="text-sm text-muted-foreground">Si se vende menos, recibes menos.</p>
        </div>
        <dl className="grid content-start gap-5 border-t-2 border-dashed border-border p-5 sm:border-t-0 sm:border-l-2 sm:p-6">
          <div className="grid gap-1">
            <dt className="text-sm text-muted-foreground">Código público</dt>
            <dd data-testid="raffle-code" className="text-lg font-bold tabular-nums select-all">
              {raffle.raffle_code}
            </dd>
          </div>
          <div className="grid gap-1">
            <dt className="text-sm text-muted-foreground">Boletos</dt>
            <dd data-testid="raffle-tickets" className="text-lg font-bold tabular-nums">
              {raffle.total_tickets}
            </dd>
          </div>
        </dl>
      </section>
      <p className="text-sm text-muted-foreground">
        Anota estos datos: cuando salgas de esta página, no podrás volver a verlos aquí.
      </p>
      <details className="text-sm text-muted-foreground">
        <summary className="min-h-11 cursor-pointer content-center rounded-md outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
          Identificadores para los pasos siguientes
        </summary>
        <dl className="grid gap-2 pt-1">
          <div>
            <dt>Sorteo</dt>
            <dd className="text-foreground wrap-anywhere select-all">{raffle.raffle_id}</dd>
          </div>
          <div>
            <dt>Premio</dt>
            <dd className="text-foreground wrap-anywhere select-all">{raffle.prize_id}</dd>
          </div>
        </dl>
      </details>
    </div>
  );
}

function Amount({ label, strong = false, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'flex items-baseline justify-between gap-4',
        strong && 'border-t border-border pt-3 text-lg font-bold',
      )}
    >
      <dt className={cn(!strong && 'text-muted-foreground')}>{label}</dt>
      <dd className="text-right whitespace-nowrap tabular-nums">{children}</dd>
    </div>
  );
}
