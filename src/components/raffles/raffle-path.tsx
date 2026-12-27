'use client';

import { startTransition, useActionState, useState, type ReactNode } from 'react';
import { takeRaffleStep } from '@/app/organizadores/sorteos/actions';
import { MoneyField, Notice, ReasonField, TextField } from '@/components/organizers/form-parts';
import { StepList } from '@/components/organizers/step-list';
import type { Person } from '@/lib/organizers/api';
import { limaToday, solesOf, typedSoles } from '@/lib/organizers/raffle-draft';
import {
  attemptAfter,
  currentStep,
  deadEnd,
  MAYBE_DONE,
  rafflePath,
  whoseTurn,
  type Attempt,
  type Fate,
  type Raffle,
  type RafflePathId,
  type RaffleStep,
  type Reference,
  type Stage,
} from '@/lib/raffles/raffle';
import { learnOfRaffle } from '@/lib/raffles/tab';
import { AnswerTo, Checkbox, Details, StepForm, TermsText, TurnOf, type Answer } from './step-parts';

/** Two shops at least: the database asks for them. */
const ENOUGH_PRICES = 2;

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

/** A price that is sent twice is one, and so is the affidavit: there is nothing to keep of them. */
const NOT_KEPT: RaffleStep[] = ['reference', 'affidavit'];

function fieldsOf(formData: FormData) {
  const typed = [...formData].filter((entry): entry is [string, string] => typeof entry[1] === 'string');
  // Who acts is not part of what is sent again.
  return Object.fromEntries(typed.filter(([name]) => name !== 'actor'));
}

function withFields(formData: FormData, fields: Record<string, string>) {
  for (const [name, value] of Object.entries(fields)) formData.set(name, value);
  return formData;
}

export function RafflePath({ raffle: known, person, people }: { raffle: Raffle; person: Person; people: Person[] }) {
  const id = known.raffle_id;
  const [answer, dispatch, pending] = useActionState(
    async (previous: Answer | null, { step, formData }: { step: RaffleStep; formData: FormData }): Promise<Answer> => {
      const before = known.attempt;
      const attempt = before?.step === step ? before : { step, fields: fieldsOf(formData) };
      const isKept = !NOT_KEPT.includes(step);
      // Before sending it: the page can be closed or read again while there is no answer.
      if (isKept) learnOfRaffle(id, { attempt });
      // The answer can also be lost between the browser and the web.
      const lost = { ok: false, message: MAYBE_DONE, fate: 'lost' as Fate, learned: undefined };
      const { learned, fate, ...said } = await takeRaffleStep(step, known, withFields(formData, attempt.fields)).catch(() => lost);
      learnOfRaffle(id, { ...learned, ...(isKept && { attempt: attemptAfter(fate, attempt, before) }) });
      return { turn: (previous?.turn ?? 0) + 1, step, fields: attempt.fields, ...said };
    },
    null,
  );
  // While it is being sent the page stays as it was: with what was typed, or with what is sent again.
  const [isAgain, setIsAgain] = useState(false);
  const raffle = pending && !isAgain ? { ...known, attempt: null } : known;
  const { attempt } = raffle;

  const stage = currentStep(raffle);
  const stop = deadEnd(raffle);
  const turn = stage ? whoseTurn(stage, raffle, people) : undefined;
  const isMine = turn?.id === person.id;

  const form = (step: RaffleStep) => ({
    send: (formData: FormData) => {
      setIsAgain(known.attempt?.step === step);
      startTransition(() => dispatch({ step, formData }));
    },
    sending: pending,
    blocked: pending,
  });
  const said = (...steps: string[]) => <AnswerTo answer={answer} steps={steps} />;
  /** After reading the page again the answer is gone, and the attempt is still there. */
  const saidOf = (step: RaffleStep) =>
    attempt?.step === step && answer?.step !== step ? <Notice>{MAYBE_DONE}</Notice> : said(step);
  const typedIn = (step: RaffleStep, field: string) => (answer?.step === step && !answer.ok ? answer.fields?.[field] : undefined);
  const forms: Record<Stage, () => ReactNode> = {
    terms: () =>
      attempt?.step === 'terms' ? (
        <StepForm {...form('terms')} name="Bases" hint="Este es el texto que se envió." submit="Enviar las mismas bases">
          <TermsText>{attempt.fields.content}</TermsText>
          {saidOf('terms')}
        </StepForm>
      ) : (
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
        {saidOf('submit')}
      </StepForm>
    ),
    valuation: () => {
      const references = raffle.references ?? [];
      const wasAdded = answer?.step === 'reference' && answer.ok;
      // The key empties the form for the next price.
      const priceForm = (
        <PriceForm key={references.length} {...form('reference')}>
          {!wasAdded && said('reference')}
        </PriceForm>
      );
      return (
        <>
          {references.length > 0 && <Prices references={references} />}
          {wasAdded && said('reference')}
          {attempt?.step === 'decision' ? (
            <SameDecision {...form('decision')} attempt={attempt}>
              {saidOf('decision')}
            </SameDecision>
          ) : references.length < ENOUGH_PRICES ? (
            priceForm
          ) : (
            <>
              <StepForm
                {...form('decision')}
                name="Aprobar el valor"
                hint={`El organizador declaró ${solesOf(raffle.declared_value)}. Si los precios salen más bajos, aprueba por el de los precios.`}
                submit="Aprobar el valor"
              >
                <MoneyField name="approved_value" label="Valor aprobado" defaultValue={typedIn('decision', 'approved_value') ?? typedSoles(raffle.declared_value)} />
                <ReasonField defaultValue={typedIn('decision', 'reason')} />
                {said('decision')}
                {answer?.code === 'CONFIRM_LOWER' && (
                  // The key takes the tick away when it was for another amount.
                  <Checkbox key={answer.fields?.approved_value} name="confirm_lower" value={answer.fields?.approved_value}>
                    Sí, apruebo por S/ {answer.fields?.approved_value}, menos de lo declarado.
                  </Checkbox>
                )}
              </StepForm>
              <Details summary="Añadir otro precio">{priceForm}</Details>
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
          hint="El valor está aprobado. Falta dejar pasar el sorteo."
          submit="Pasar a revisión legal"
        >
          {saidOf('valuation_gate')}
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
        <TermsText>{raffle.terms ?? ''}</TermsText>
        {saidOf('legal')}
      </StepForm>
    ),
    publish: () => (
      <StepForm
        {...form('publish')}
        name="Publicación"
        hint="Al publicarlo empieza la venta, y las bases quedan fijadas con este texto y este mínimo."
        submit="Publicar sorteo"
      >
        <TermsText>{raffle.terms ?? ''}</TermsText>
        <MinimumLine raffle={raffle} />
        {saidOf('publish')}
      </StepForm>
    ),
  };

  const canRewrite = raffle.status === 'DRAFT' && attempt?.step !== 'submit' && person.id === raffle.owner;
  const done: Partial<Record<RafflePathId, ReactNode>> = {
    terms: raffle.terms !== undefined &&
      (canRewrite ? (
        // Once they are changed, it folds again.
        <Details key={raffle.terms} summary="Cambiar las bases" open={typedIn('terms', 'content') !== undefined}>
          <TermsForm {...form('terms')} submit="Guardar cambios" defaultValue={typedIn('terms', 'content') ?? raffle.terms} />
        </Details>
      ) : (
        <Details summary="Leer las bases">
          <TermsText>{raffle.terms}</TermsText>
        </Details>
      )),
    valuation: <MinimumLine raffle={raffle} />,
  };

  const path = rafflePath(raffle);
  const contentOf = (step: RafflePathId, isCurrent: boolean): ReactNode => {
    if (!isCurrent) return <>{said(...ANSWERS[step])}{done[step]}</>;
    if (stop) return <Notice>{stop}</Notice>;
    return isMine && stage ? forms[stage]() : <TurnOf person={turn} />;
  };
  const content = Object.fromEntries(
    path.map(({ id: step, state }) => [step, state === 'todo' ? null : contentOf(step, state === 'current')]),
  );

  return <StepList label="Camino del sorteo" path={path} content={content} />;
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

/** Another value would be another decision, and the first one may be made. */
function SameDecision({ attempt, children, ...form }: FormProps & { attempt: Attempt }) {
  return (
    <StepForm {...form} name="Aprobar el valor" hint="Esta es la aprobación que se envió." submit="Enviar la misma aprobación">
      <p className="font-medium wrap-anywhere">
        S/ {attempt.fields.approved_value}
        <span className="block text-sm font-normal text-muted-foreground">{attempt.fields.reason}</span>
      </p>
      {children}
    </StepForm>
  );
}

function PriceForm({ children, ...form }: FormProps) {
  const today = limaToday(new Date());
  return (
    <StepForm
      {...form}
      name="Añadir un precio"
      hint="Busca el premio en dos comercios distintos, con un precio de los últimos 30 días."
      submit="Añadir precio"
    >
      <TextField name="source_name" label="Comercio" />
      <TextField name="source_url" type="url" label="Página del producto" hint="Completa, con https://." />
      <MoneyField name="price" label="Precio" />
      <TextField name="captured_on" type="date" label="Visto el" defaultValue={today} max={today} className="h-11 sm:w-52" />
      {children}
    </StepForm>
  );
}

function Prices({ references }: { references: Reference[] }) {
  return (
    <ul aria-label="Precios encontrados" className="divide-y divide-border rounded-lg bg-card px-5 shadow-(--shadow-card) sm:px-6">
      {references.map(({ id, source_name, price }) => (
        <li key={id} className="flex items-baseline justify-between gap-4 py-3">
          <span className="wrap-anywhere">{source_name}</span>
          <span className="font-medium whitespace-nowrap tabular-nums">{solesOf(price)}</span>
        </li>
      ))}
    </ul>
  );
}

function MinimumLine({ raffle: { decision } }: { raffle: Raffle }) {
  if (!decision?.minimum) return null;
  const { tickets, amount } = decision.minimum;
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
