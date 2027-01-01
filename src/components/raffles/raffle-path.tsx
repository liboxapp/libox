'use client';

import { startTransition, useActionState, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { takeRaffleStep } from '@/app/organizadores/sorteos/actions';
import { MoneyField, Notice, ReasonField, TextField } from '@/components/organizers/form-parts';
import { StepList } from '@/components/organizers/step-list';
import type { Person } from '@/lib/organizers/api';
import { dateLabel } from '@/lib/organizers/copy';
import { limaToday, solesOf, typedSoles } from '@/lib/organizers/raffle-draft';
import {
  ALREADY_DONE,
  canAccept,
  currentStep,
  deadEnd,
  enoughPrices,
  isDone,
  isForOwner,
  MAYBE_DONE,
  rafflePath,
  termsOf,
  whoseTurn,
  whyBlocked,
  type PendingDocument,
  type Raffle,
  type RafflePathId,
  type RaffleStep,
  type Reference,
  type Stage,
  type StepResult,
} from '@/lib/raffles/raffle';
import { AnswerTo, ChangedSince, Checkbox, Details, isWebThere, OwnersTurn, StepForm, TermsText, TurnOf, type Answer } from './step-parts';
import { StubLine } from './ticket';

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

type Sending = { step: RaffleStep; formData: FormData; shown: Raffle };

type Props = {
  raffle: Raffle;
  person: Person;
  /** The one that the owner has to accept, or why it cannot be told. */
  affidavit?: PendingDocument | string;
};

export function RafflePath({ raffle, person, affidavit }: Props) {
  const router = useRouter();
  const terms = raffle.terms?.content;
  /** What is typed in the terms and not saved, and the terms it started from: the page may have read others since. */
  const [typed, setTyped] = useState<{ content: string; from: Raffle['terms'] } | null>(null);
  if (typed && typed.content === terms) setTyped(null);

  const [answered, dispatch, pending] = useActionState(
    async (previous: Answer | null, { step, formData, shown }: Sending): Promise<Answer> => {
      // The answer can also be lost between the browser and the web.
      const result = await takeRaffleStep(step, shown, formData).catch(async (): Promise<StepResult> => {
        if (await isWebThere()) router.refresh();
        return { ok: false, message: MAYBE_DONE, fate: 'lost' };
      });
      const fields = fieldsOf(formData);
      if (step === 'terms' && result.ok) {
        // Whoever kept on typing goes on from what was just saved.
        setTyped((now) => now && { ...now, from: { content: termsOf(fields.content ?? '') } });
      }
      return { turn: (previous?.turn ?? 0) + 1, step, fields, ...result };
    },
    null,
  );
  /** What nobody knew then, the page may know now. */
  const isKnown = answered?.fate === 'lost' && isDone(answered.step as RaffleStep, raffle, answered.fields ?? {});
  const answer = isKnown ? { ...answered, ok: true, message: ALREADY_DONE } : answered;
  /** The page is showing the terms that are saved, next to what is typed. */
  const isTold = answer?.code === 'TERMS_CHANGED';
  /** The form of the terms, which is under its answer when they are being changed, says it in its field. */
  const isInTerms = answer?.step === 'terms' && answer.problems !== undefined;

  const stage = currentStep(raffle);
  const stop = deadEnd(raffle);
  /** Of those who are not staff, only the owner can read the raffle. */
  const isOwner = !person.staff;
  const turn = stage ? whoseTurn(stage) : undefined;
  /** Not everybody of the staff can read the valuation, and it may be over. */
  const isValuing = stage === 'valuation' && person.staff && !raffle.valuation;
  const isMine = stage !== null && (isForOwner(stage) ? isOwner : turn === person.role);

  const form = (step: RaffleStep) => ({
    send: (formData: FormData) => {
      const shown = step === 'terms' && typed && !isTold ? { ...raffle, terms: typed.from } : raffle;
      startTransition(() => dispatch({ step, formData, shown }));
    },
    sending: pending,
    blocked: pending,
    answer: answer?.step === step ? answer : null,
  });
  const said = (...steps: string[]) => <AnswerTo answer={answer} steps={steps} />;
  const typedIn = (step: RaffleStep, field: string) => (answer?.step === step && !answer.ok ? answer.fields?.[field] : undefined);
  const termsForm = {
    ...form('terms'),
    defaultValue: typed?.content ?? terms,
    onType: (content: string) => setTyped((now) => ({ content, from: now ? now.from : raffle.terms })),
  };
  const approved = raffle.valuation?.approved_value;
  const forms: Record<Stage, () => ReactNode> = {
    terms: () => (
      <TermsForm {...termsForm} submit="Guardar bases">
        {said('terms')}
      </TermsForm>
    ),
    affidavit: () => {
      if (typeof affidavit === 'string') return <Notice>{affidavit}</Notice>;
      if (affidavit && !canAccept(affidavit)) return <Notice>{whyBlocked(affidavit)}</Notice>;
      return (
        <StepForm
          {...form('affidavit')}
          name="Declaración jurada"
          hint="Es un documento de ensayo: el texto definitivo lo escribe el abogado."
          submit="Aceptar declaración"
        >
          <input type="hidden" name="version_id" value={affidavit?.version_id ?? ''} />
          {/* The key: a tick is for the version that was there. */}
          <Checkbox key={affidavit?.version_id} name="accepted">
            <span>
              Acepto la declaración jurada de titularidad del premio para este sorteo.
              {affidavit?.reason === 'REACEPTACION_REQUERIDA' && <ChangedSince />}
            </span>
          </Checkbox>
          {said('affidavit')}
        </StepForm>
      );
    },
    submit: () => (
      <StepForm
        {...form('submit')}
        name="Envío a revisión"
        hint={
          typed
            ? 'Tienes cambios sin guardar en las bases, y no se enviarán. Después ya no se pueden cambiar.'
            : 'Se envía con las bases que guardaste. Después ya no se pueden cambiar.'
        }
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
                hint="Si los precios salen más bajos que el valor declarado, aprueba por el de los precios."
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
          {isTold && (
            <Details summary="Leer las bases guardadas" open>
              <TermsText>{terms}</TermsText>
            </Details>
          )}
          {/* It starts again whenever the terms change, with what is not saved. */}
          <Details key={terms} summary="Cambiar las bases" open={typed !== null}>
            <TermsForm {...termsForm} submit="Guardar cambios" />
          </Details>
        </>
      ) : (
        <>
          <Details summary="Leer las bases">
            <TermsText>{terms}</TermsText>
          </Details>
          {typed && (
            <Details summary="Lo que escribiste y no se guardó" open>
              <TermsText>{typed.content}</TermsText>
            </Details>
          )}
        </>
      )),
    valuation: (
      <>
        {approved && (
          <p className="text-secondary-foreground">
            Valor aprobado: <span className="font-medium text-foreground tabular-nums">{solesOf(approved)}</span>.
          </p>
        )}
        <MinimumLine raffle={raffle} />
      </>
    ),
  };

  const path = rafflePath(raffle);
  const contentOf = (step: RafflePathId, isCurrent: boolean): ReactNode => {
    if (!isCurrent) return <>{!isInTerms && said(...ANSWERS[step])}{done[step]}</>;
    if (stop) return <Notice>{stop}</Notice>;
    if (step === 'affidavit') return isOwner ? forms.affidavit() : <OwnersTurn of="sorteo" />;
    if (isMine && stage) {
      return (
        <>
          {!isOwner && <Prize raffle={raffle} />}
          {forms[stage]()}
        </>
      );
    }
    return turn ? <TurnOf role={turn} isValuing={isValuing} /> : <OwnersTurn of="sorteo" />;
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

type FormProps = Pick<Parameters<typeof StepForm>[0], 'send' | 'sending' | 'blocked' | 'answer' | 'children'>;

type TermsFormProps = FormProps & { submit: string; defaultValue?: string; onType: (content: string) => void };

function TermsForm({ submit, defaultValue, onType, children, ...form }: TermsFormProps) {
  return (
    <StepForm {...form} name="Bases" hint="Son las reglas del sorteo, y se publican tal como las escribas." submit={submit}>
      <TextField
        name="content"
        label="Bases del sorteo"
        hint="La plantilla es de ensayo: la definitiva la escribe el abogado."
        rows={8}
        defaultValue={defaultValue}
        onChange={({ target }) => onType(target.value)}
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
      <TextField name="captured_on" type="date" label="Visto el" defaultValue={typed('captured_on') ?? today} max={today} className="h-[2.75rem] sm:w-52" />
      {children}
    </StepForm>
  );
}

/** What is being reviewed: the title of the raffle does not have to say it. */
function Prize({ raffle: { prize } }: { raffle: Raffle }) {
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-3 pb-2">
      <StubLine label="Premio">
        <span className="wrap-anywhere">{prize.title}</span>
      </StubLine>
      <StubLine label="Valor declarado">{solesOf(prize.declared_value)}</StubLine>
      {prize.description && (
        <div className="grid basis-full gap-1">
          <dt className="text-caption text-muted-foreground">Descripción</dt>
          <dd className="whitespace-pre-wrap wrap-anywhere">{prize.description}</dd>
        </div>
      )}
    </dl>
  );
}

function Prices({ references }: { references: Reference[] }) {
  return (
    <ul aria-label="Precios encontrados" className="divide-y divide-border rounded-lg bg-card px-5 shadow-decision sm:px-6">
      {references.map(({ reference_id, source_name, price, captured_on, author_party }) => (
        <li key={reference_id} className="flex flex-wrap items-baseline gap-x-4 py-3">
          <span className="grow basis-[6.5rem]">
            {source_name}
            <span className="block text-caption text-muted-foreground">
              Visto el {dateLabel(captured_on)}
              {author_party !== 'LIBOX' && '. Lo aportó el organizador y no cuenta para aprobar'}
            </span>
          </span>
          <span className="ml-auto text-right font-medium tabular-nums">{solesOf(price)}</span>
        </li>
      ))}
    </ul>
  );
}

function MinimumLine({ raffle: { minimum } }: { raffle: Raffle }) {
  if (!minimum) return null;
  const { tickets, amount } = minimum;
  return (
    <p className="text-secondary-foreground">
      Mínimo para que se sortee:{' '}
      <span className="font-medium text-foreground tabular-nums">
        {tickets} {tickets === 1 ? 'boleto' : 'boletos'}, <span className="inline-block">{solesOf(amount)}</span>
      </span>
      . Con menos, se cancela.
    </p>
  );
}
