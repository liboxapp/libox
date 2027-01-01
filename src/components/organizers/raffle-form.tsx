'use client';

import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { createRaffle, type RaffleState } from '@/app/organizadores/actions';
import { rafflePage } from '@/lib/organizers/copy';
import { DRAFT_FIELDS, type DraftFields } from '@/lib/organizers/raffle-draft';
import { MAYBE_CREATED } from '@/lib/raffles/raffle';
import { cn } from '@/lib/utils';
import { controlClass, Field, FormAnswer, MoneyField, Notice, stopAtHalfDate, SubmitButton, TextField, Unwrapped, useControl, WithProblems } from './form-parts';
import { typedIn, useSentAction } from './sent-action';
import { ShownActorField } from './shown-actor';

const lostRaffle = (_previous: RaffleState, formData: FormData) => ({
  message: MAYBE_CREATED,
  typed: Object.fromEntries(DRAFT_FIELDS.map((name) => [name, typedIn(formData, name)])) as DraftFields,
});

/** Once the raffle exists, its own page takes over. */
export function RaffleForm({ organizer, saleEnd }: { organizer: string; saleEnd: string }) {
  const router = useRouter();
  const [state, action, , turn] = useSentAction(async (previous: RaffleState, formData: FormData) => {
    const next = await createRaffle(previous, formData);
    if (next && 'created' in next) {
      // Going back leads to the organizer, and not to a form that was already sent.
      router.replace(rafflePage(next.created));
    }
    return next;
  }, lostRaffle);
  if (state && 'created' in state) return <Notice ok>Creaste el sorteo. Abriendo su página…</Notice>;
  const typed: Partial<DraftFields> = state?.typed ?? {};

  return (
    <form action={action} noValidate onSubmit={stopAtHalfDate} className="grid gap-8 rounded-lg bg-card p-5 shadow-decision sm:p-6">
      <WithProblems problems={state?.problems} turn={turn}>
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
            className="h-[2.75rem] sm:w-64"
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
          <p className="text-secondary-foreground">
            Después de crearlo solo podrás cambiar las bases. Para corregir otro dato tendrías que crear otro sorteo.
          </p>
          {state && <FormAnswer>{state.message}</FormAnswer>}
          <SubmitButton>Crear sorteo</SubmitButton>
        </div>
      </WithProblems>
    </form>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-5">
      <legend className="mb-4 text-h2">{title}</legend>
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
  const control = useControl(name);
  return (
    <Field id={control.id} name={name} label={label}>
      <Unwrapped>
        <select
          // React resets the form after sending it, and a select would go back to its first default.
          key={defaultValue}
          {...control}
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
      </Unwrapped>
    </Field>
  );
}
