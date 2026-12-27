'use client';

import { useActionState, useId, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { createRaffle, type RaffleState } from '@/app/organizadores/actions';
import { rafflePage } from '@/lib/organizers/copy';
import { DRAFT_FIELDS, type DraftFields } from '@/lib/organizers/raffle-draft';
import { MAYBE_CREATED } from '@/lib/raffles/raffle';
import { keepRaffle } from '@/lib/raffles/tab';
import { cn } from '@/lib/utils';
import { controlClass, Field, MoneyField, Notice, SubmitButton, TextField } from './form-parts';
import { ShownActorField } from './shown-actor';

/** Once the raffle exists, the tab keeps it and its own page takes over. */
export function RaffleForm({ organizer, saleEnd }: { organizer: string; saleEnd: string }) {
  const router = useRouter();
  const [state, action] = useActionState(async (previous: RaffleState, formData: FormData) => {
    // The answer can also be lost between the browser and the web.
    const next = await createRaffle(previous, formData).catch(() => ({
      message: MAYBE_CREATED,
      typed: Object.fromEntries(DRAFT_FIELDS.map((name) => [name, String(formData.get(name) ?? '')])) as DraftFields,
    }));
    if (next && 'created' in next) {
      keepRaffle(next.created);
      // Going back leads to the organizer, and not to a form that was already sent.
      router.replace(rafflePage(next.created.raffle_id));
    }
    return next;
  }, null);
  if (state && 'created' in state) return <Notice ok>Creaste el sorteo. Abriendo su página…</Notice>;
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
        <MoneyField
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
          rows={3}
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
        <MoneyField
          name="target_net"
          label="Lo que quieres recibir"
          hint="Al menos, el valor del premio. Si es mucho más, no se podrá publicar. La comisión de Libox se suma aparte."
          defaultValue={typed.target_net}
        />
        <MoneyField name="ticket_price" label="Precio del boleto" defaultValue={typed.ticket_price} />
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

function Choice({
  label,
  options,
  defaultValue,
  name,
}: {
  name: keyof DraftFields;
  label: string;
  defaultValue: string;
  options: [string, string][];
}) {
  const id = useId();
  return (
    <Field id={id} label={label}>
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
