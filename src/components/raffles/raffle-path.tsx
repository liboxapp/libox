'use client';

import { startTransition, useActionState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { takeRaffleStep } from '@/app/organizadores/sorteos/actions';
import { MoneyField, Notice, ReasonField, TextField } from '@/components/organizers/form-parts';
import { StepList } from '@/components/organizers/step-list';
import type { Person } from '@/lib/organizers/api';
import { dateLabel } from '@/lib/organizers/copy';
import { limaToday, solesOf, typedSoles } from '@/lib/organizers/raffle-draft';
import {
  ALREADY_DONE,
  currentStep,
  deadEnd,
  enoughPrices,
  isDone,
  isForOwner,
  MAYBE_DONE,
  rafflePath,
  whoseTurn,
  type Raffle,
  type RafflePathId,
  type RaffleStep,
  type Reference,
  type Stage,
  type StepResult,
} from '@/lib/raffles/raffle';
import { AnswerTo, Checkbox, Details, OwnersTurn, StepForm, TermsText, TurnOf, type Answer } from './step-parts';

/** The names of what is sent within each step of the path. */
const ANSWERS: Record<RafflePathId, string[]> = {
  draft: [],
  terms: ['terms'],
  affidavit: ['affidavit'],
  submit: ['submit'],
  valuation: ['reference', 'decision', 'valuation_gate'],
  legal: ['legal'],
  publish: ['publish'],
};

function fieldsOf(formData: FormData) {
  return Object.fromEntries([...formData].filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
}

/** Next leaves the page when it cannot read it again, and what was typed would go with it. */
const isWebThere = () =>
  fetch(window.location.href, { method: 'HEAD' }).then(
    ({ ok }) => ok,
    () => false,
  );

/** What nobody knew when it was answered, the page may know now. */
const isKnownNow = (answer: Answer, raffle: Raffle) =>
  answer.fate === 'lost' && isDone(answer.step as RaffleStep, raffle, answer.fields ?? {});

/** How many times the terms were saved from this page, for their form to fold after each. */
function savesOf(answer: Answer | null, raffle: Raffle): number {
  if (!answer) return 0;
  const isSaved = answer.step === 'terms' && (answer.ok || isKnownNow(answer, raffle));
  return (answer.saves ?? 0) + (isSaved ? 1 : 0);
}

export function RafflePath({ raffle, person, people }: { raffle: Raffle; person: Person; people: Person[] }) {
  const router = useRouter();
  const [answered, dispatch, pending] = useActionState(
    async (previous: Answer | null, { step, formData }: { step: RaffleStep; formData: FormData }): Promise<Answer> => {
      // The answer can also be lost between the browser and the web.
      const result = await takeRaffleStep(step, raffle, formData).catch(async (): Promise<StepResult> => {
        if (await isWebThere()) router.refresh();
        return { ok: false, message: MAYBE_DONE, fate: 'lost' };
      });
      return { turn: (previous?.turn ?? 0) + 1, step, fields: fieldsOf(formData), saves: savesOf(previous, raffle), ...result };
    },
    null,
  );
  const answer = answered && isKnownNow(answered, raffle) ? { ...answered, ok: true, message: ALREADY_DONE } : answered;

  const stage = currentStep(raffle);
  const stop = deadEnd(raffle);
  /** Of those who are not staff, only the owner can read the raffle. */
  const isOwner = !person.staff;
  const turn = stage ? whoseTurn(stage, people) : undefined;
  /** Not everybody of the staff can read the valuation, and it may be over. */
  const isValuing = stage === 'valuation' && person.staff && !raffle.valuation;
  const isMine = stage !== null && (isForOwner(stage) ? isOwner : turn?.id === person.id);

  const form = (step: RaffleStep) => ({
    send: (formData: FormData) => startTransition(() => dispatch({ step, formData })),
    sending: pending,
    blocked: pending,
  });
  const said = (...steps: string[]) => <AnswerTo answer={answer} steps={steps} />;
  const typedIn = (step: RaffleStep, field: string) => (answer?.step === step && !answer.ok ? answer.fields?.[field] : undefined);
  const terms = raffle.terms?.content;
  const approved = raffle.valuation?.approved_value;
  const forms: Record<Stage, () => ReactNode> = {
    terms: () => (
      <TermsForm {...form('terms')} submit="Guardar bases" defaultValue={typedIn('terms', 'content')}>
        {said('terms')}
      </TermsForm>
    ),
    affidavit: () => (
      <StepForm
        {...form('affidavit')}
        name="Declaración jurada"
        hint="Es un documento de ensayo: el texto definitivo lo escribe el abogado."
        submit="Aceptar declaración"
      >
        <Checkbox name="accepted">Acepto la declaración jurada de titularidad del premio para este sorteo.</Checkbox>
        {said('affidavit')}
      </StepForm>
    ),
    submit: () => (
      <StepForm
        {...form('submit')}
        name="Envío a revisión"
        hint="Se envía con las bases que guardaste. Después ya no se pueden cambiar."
        submit="Enviar a revisión"
      >
        {said('submit')}
      </StepForm>
    ),
    valuation: () => {
      const references = raffle.valuation?.references ?? [];
      const wasAdded = answer?.step === 'reference' && answer.ok;
      // The key empties the form for the next price. A price of somebody else changes it too.
      const priceForm = (
        <PriceForm key={references.length} {...form('reference')} typed={(field) => typedIn('reference', field)}>
          {!wasAdded && said('reference')}
        </PriceForm>
      );
      return (
        <>
          {references.length > 0 && <Prices references={references} />}
          {wasAdded && said('reference')}
          {!enoughPrices(references) ? (
            priceForm
          ) : (
            <>
              <StepForm
                {...form('decision')}
                name="Aprobar el valor"
                hint={`El organizador declaró ${solesOf(raffle.prize.declared_value)}. Si los precios salen más bajos, aprueba por el de los precios.`}
                submit="Aprobar el valor"
              >
                <MoneyField name="approved_value" label="Valor aprobado" defaultValue={typedIn('decision', 'approved_value') ?? typedSoles(raffle.prize.declared_value)} />
                <ReasonField defaultValue={typedIn('decision', 'reason')} />
                {said('decision')}
                {answer?.code === 'CONFIRM_LOWER' && (
                  // The key takes the tick away when it was for another amount.
                  <Checkbox key={answer.fields?.approved_value} name="confirm_lower" value={answer.fields?.approved_value}>
                    Sí, apruebo por S/ {answer.fields?.approved_value}, menos de lo declarado.
                  </Checkbox>
                )}
              </StepForm>
              <Details summary="Añadir otro precio" open={typedIn('reference', 'price') !== undefined}>
                {priceForm}
              </Details>
            </>
          )}
        </>
      );
    },
    valuation_gate: () => (
      <>
        {said('decision')}
        <StepForm
          {...form('valuation_gate')}
          name="Pasar a revisión legal"
          hint={`El valor está aprobado${approved ? ` en ${solesOf(approved)}` : ''}. Falta dejar pasar el sorteo.`}
          submit="Pasar a revisión legal"
        >
          {said('valuation_gate')}
        </StepForm>
      </>
    ),
    legal: () => (
      <StepForm
        {...form('legal')}
        name="Revisión legal"
        hint="Lee las bases antes de darla por pasada."
        submit="Dar por pasada"
      >
        <TermsText>{terms ?? ''}</TermsText>
        {said('legal')}
      </StepForm>
    ),
    publish: () => (
      <StepForm
        {...form('publish')}
        name="Publicación"
        hint="Al publicarlo empieza la venta, y las bases quedan fijadas con este texto y este mínimo."
        submit="Publicar sorteo"
      >
        <TermsText>{terms ?? ''}</TermsText>
        <MinimumLine raffle={raffle} />
        {said('publish')}
      </StepForm>
    ),
  };

  const done: Partial<Record<RafflePathId, ReactNode>> = {
    terms: terms !== undefined &&
      (raffle.status === 'DRAFT' && isOwner ? (
        <>
          {answer?.code === 'TERMS_CHANGED' && (
            <Details summary="Leer las bases guardadas" open>
              <TermsText>{terms}</TermsText>
            </Details>
          )}
          {/* It folds once they are saved here. When another tab changes them, what is being typed stays. */}
          <Details key={savesOf(answered, raffle)} summary="Cambiar las bases" open={typedIn('terms', 'content') !== undefined}>
            <TermsForm {...form('terms')} submit="Guardar cambios" defaultValue={typedIn('terms', 'content') ?? terms} />
          </Details>
        </>
      ) : (
        <Details summary="Leer las bases">
          <TermsText>{terms}</TermsText>
        </Details>
      )),
    valuation: (
      <>
        {approved && (
          <p className="text-sm text-muted-foreground">
            Valor aprobado: <span className="font-medium text-foreground tabular-nums">{solesOf(approved)}</span>.
          </p>
        )}
        <MinimumLine raffle={raffle} />
      </>
    ),
  };

  const path = rafflePath(raffle);
  const contentOf = (step: RafflePathId, isCurrent: boolean): ReactNode => {
    if (!isCurrent) return <>{said(...ANSWERS[step])}{done[step]}</>;
    if (stop) return <Notice>{stop}</Notice>;
    if (step === 'affidavit') return isOwner ? forms.affidavit() : <OwnersTurn />;
    if (isMine && stage) return forms[stage]();
    return turn ? <TurnOf person={turn} isValuing={isValuing} /> : <OwnersTurn />;
  };
  const content = Object.fromEntries(
    path.map(({ id: step, state }) => [step, state === 'todo' ? null : contentOf(step, state === 'current')]),
  );

  return (
    <div className="grid gap-6">
      {stop && !stage && <Notice>{stop}</Notice>}
      <StepList label="Camino del sorteo" path={path} content={content} />
    </div>
  );
}

type FormProps = Pick<Parameters<typeof StepForm>[0], 'send' | 'sending' | 'blocked' | 'children'>;

function TermsForm({ submit, defaultValue, children, ...form }: FormProps & { submit: string; defaultValue?: string }) {
  return (
    <StepForm {...form} name="Bases" hint="Son las reglas del sorteo, y se publican tal como las escribas." submit={submit}>
      <TextField
        name="content"
        label="Bases del sorteo"
        hint="La plantilla es de ensayo: la definitiva la escribe el abogado."
        rows={8}
        defaultValue={defaultValue}
      />
      {children}
    </StepForm>
  );
}

function PriceForm({ typed, children, ...form }: FormProps & { typed: (field: string) => string | undefined }) {
  const today = limaToday(new Date());
  return (
    <StepForm
      {...form}
      name="Añadir un precio"
      hint="Busca el premio en dos comercios distintos, con un precio de los últimos 30 días."
      submit="Añadir precio"
    >
      <TextField name="source_name" label="Comercio" defaultValue={typed('source_name')} />
      <TextField name="source_url" type="url" label="Página del producto" hint="Completa, con https://." defaultValue={typed('source_url')} />
      <MoneyField name="price" label="Precio" defaultValue={typed('price')} />
      <TextField name="captured_on" type="date" label="Visto el" defaultValue={typed('captured_on') ?? today} max={today} className="h-11 sm:w-52" />
      {children}
    </StepForm>
  );
}

function Prices({ references }: { references: Reference[] }) {
  return (
    <ul aria-label="Precios encontrados" className="divide-y divide-border rounded-lg bg-card px-5 shadow-(--shadow-card) sm:px-6">
      {references.map(({ reference_id, source_name, price, captured_on, author_party }) => (
        <li key={reference_id} className="flex items-baseline justify-between gap-4 py-3">
          <span className="wrap-anywhere">
            {source_name}
            <span className="block text-sm text-muted-foreground">
              Visto el {dateLabel(captured_on)}
              {author_party !== 'LIBOX' && '. Lo aportó el organizador y no cuenta para aprobar'}
            </span>
          </span>
          <span className="font-medium whitespace-nowrap tabular-nums">{solesOf(price)}</span>
        </li>
      ))}
    </ul>
  );
}

function MinimumLine({ raffle: { minimum } }: { raffle: Raffle }) {
  if (!minimum) return null;
  const { tickets, amount } = minimum;
  return (
    <p className="text-sm text-muted-foreground">
      Mínimo para que se sortee:{' '}
      <span className="font-medium text-foreground tabular-nums">
        {tickets} {tickets === 1 ? 'boleto' : 'boletos'}, <span className="whitespace-nowrap">{solesOf(amount)}</span>
      </span>
      . Con menos, se cancela.
    </p>
  );
}
