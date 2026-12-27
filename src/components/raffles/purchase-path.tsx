'use client';

import { startTransition, useActionState, useState } from 'react';
import { registerIdentityResult } from '@/app/organizadores/actions';
import { takePurchaseStep } from '@/app/organizadores/sorteos/actions';
import { Notice, TextField } from '@/components/organizers/form-parts';
import { IdentityForm } from '@/components/organizers/sign-up-forms';
import { StepList } from '@/components/organizers/step-list';
import { Button } from '@/components/ui/button';
import type { Person } from '@/lib/organizers/api';
import { limaDateTime, limaTime, solesOf } from '@/lib/organizers/raffle-draft';
import {
  attemptAfter,
  MAYBE_DONE,
  NOT_CHARGED,
  purchasePath,
  type Fate,
  type Purchase,
  type PurchaseResult,
  type PurchaseStep,
  type RaffleForSale,
} from '@/lib/raffles/raffle';
import { learnOfPurchase, type TabRaffle } from '@/lib/raffles/tab';
import { AnswerTo, Checkbox, Details, focusNextStep, StepForm, takeDueFocus, TermsText, type Answer } from './step-parts';
import { StubLine, Ticket } from './ticket';

/** The order takes no payment, or has one whose reference was lost before charging it. Another one is needed. */
const NEEDS_ANOTHER = ['ERR_ORDER_RESERVATION_EXPIRED', 'ERR_ORDER_PAYMENT_PENDING'];

const ticketsText = (quantity: number | string) => `${quantity} ${Number(quantity) === 1 ? 'boleto' : 'boletos'}`;

export function PurchasePath({ raffle, person }: { raffle: TabRaffle; person: Person }) {
  const id = raffle.raffle_id;
  const purchase = raffle.purchases?.[person.id] ?? {};
  const learn = (learned: Purchase | null) => learnOfPurchase(id, person.id, learned);
  const startAgain = () => {
    focusNextStep();
    learn(null);
  };

  const [identity, registerIdentity] = useActionState(registerIdentityResult, null);
  const [answer, dispatch, pending] = useActionState(
    async (previous: Answer | null, { step, formData }: { step: PurchaseStep; formData: FormData }): Promise<Answer> => {
      // The answer can also be lost between the browser and the web.
      const take = (next: PurchaseStep, sent: Purchase): Promise<PurchaseResult> =>
        takePurchaseStep(next, raffle, sent, formData).catch(() => ({
          ok: false,
          message: next === 'open' ? NOT_CHARGED : MAYBE_DONE,
          fate: 'lost' as Fate,
        }));
      const answerWith = ({ ok, message, code }: PurchaseResult) => ({
        turn: (previous?.turn ?? 0) + 1,
        step,
        ok,
        message,
        code,
      });

      if (step === 'reserve') {
        // Kept before sending it: if the answer is lost, the same key asks for the same order.
        const attempt = purchase.attempt ?? {
          key: crypto.randomUUID(),
          trace: crypto.randomUUID(),
          quantity: String(formData.get('quantity') ?? '').trim(),
        };
        learn({ attempt });
        const result = await take('reserve', { ...purchase, attempt });
        learn({ ...result.learned, attempt: attemptAfter(result.fate, attempt, purchase.attempt) });
        return answerWith(result);
      }

      let sent = purchase;
      if (step === 'pay' && !purchase.reference) {
        const opened = await take('open', purchase);
        if (!opened.ok) return answerWith(opened);
        // Kept before charging it: whatever happens next, the same payment can be asked for.
        learn({ ...opened.learned });
        sent = { ...purchase, ...opened.learned };
      }
      const result = await take(step, sent);
      if (result.learned) learn(result.learned);
      return answerWith(result);
    },
    null,
  );

  /** What is being sent had been sent before: the page goes on showing it. */
  const [isAgain, setIsAgain] = useState(false);
  const form = (step: PurchaseStep) => ({
    send: (formData: FormData) => {
      setIsAgain(Boolean(purchase.attempt));
      startTransition(() => dispatch({ step, formData }));
    },
    sending: pending,
    blocked: pending,
  });
  const said = (step: PurchaseStep) => <AnswerTo answer={answer} steps={[step]} />;

  if (purchase.settled) return <Settled raffle={raffle} purchase={purchase} again={startAgain} />;

  const { attempt, order, reference } = purchase;
  const path = purchasePath(person.verified, purchase);
  const step = path.find(({ state }) => state === 'current')?.id;
  const isLost = Boolean(attempt) && (!pending || isAgain);

  return (
    <StepList
      label="Camino de la compra"
      path={path}
      content={{
        identity:
          step === 'identity' ? (
            <div ref={takeDueFocus} tabIndex={-1} role="group" aria-label="Identidad" className="rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              <IdentityForm state={identity} action={registerIdentity} />
            </div>
          ) : (
            identity?.ok && <Notice ok>{identity.message}</Notice>
          ),
        rules:
          step === 'rules' ? (
            <StepForm
              {...form('rules')}
              name="Reglamento"
              hint="Es un documento de ensayo: el texto definitivo lo escribe el abogado."
              submit="Aceptar reglamento"
            >
              <Checkbox name="accepted">Acepto el reglamento de los sorteos de Libox.</Checkbox>
              {said('rules')}
            </StepForm>
          ) : (
            said('rules')
          ),
        reserve:
          step === 'reserve' ? (
            <StepForm
              {...form('reserve')}
              name="Boletos"
              hint={`Cada boleto cuesta ${solesOf(raffle.ticket_price)}. La venta termina el ${limaDateTime(raffle.ends_at)}.`}
              submit={isLost ? 'Enviar la misma compra' : 'Reservar boletos'}
            >
              {isLost ? (
                <p className="font-medium">{ticketsText(attempt?.quantity ?? '')}</p>
              ) : (
                <TextField name="quantity" label="¿Cuántos boletos?" inputMode="numeric" defaultValue="1" className="sm:w-28" />
              )}
              {raffle.terms && (
                <Details summary="Leer las bases">
                  <TermsText>{raffle.terms}</TermsText>
                </Details>
              )}
              {/* After a reload the answer is gone, and the attempt is still there. */}
              {isLost && answer?.step !== 'reserve' ? <Notice>{MAYBE_DONE}</Notice> : said('reserve')}
            </StepForm>
          ) : (
            said('reserve')
          ),
        pay: step === 'pay' && order && (
          <StepForm
            {...form('pay')}
            name="Pago"
            hint="Aquí no hay pasarela de pago: al pulsar se simula que el cobro entró."
            submit={`Pagar ${solesOf(order.cash_amount)}`}
          >
            <p className="font-medium">
              {ticketsText(order.quantity)}, {solesOf(order.cash_amount)}
              {order.reserved_until && (
                <span className="block text-sm font-normal text-muted-foreground">
                  Reservados hasta las {limaTime(order.reserved_until)}.
                </span>
              )}
            </p>
            {reference && !pending && answer?.step !== 'pay' ? <Notice>{MAYBE_DONE}</Notice> : said('pay')}
            {!reference && answer?.code && NEEDS_ANOTHER.includes(answer.code) && (
              <Button variant="outline" onClick={startAgain} className="w-full sm:w-auto sm:justify-self-start">
                Empezar otra compra
              </Button>
            )}
          </StepForm>
        ),
      }}
    />
  );
}

/** How it ended. Money that came in without a ticket is said as it is. */
function Settled({ raffle, purchase, again }: { raffle: RaffleForSale; purchase: Purchase; again: () => void }) {
  const { settled, order } = purchase;
  if (!settled || !order) return null;
  if (!settled.applied) {
    return (
      <div className="grid gap-4">
        <Notice focus>El pago entró, pero no se emitieron los boletos. No pagues otra vez.</Notice>
        <p className="text-muted-foreground">
          Entraron {solesOf(order.cash_amount)} por {ticketsText(order.quantity)}. La devolución todavía no se puede hacer
          desde aquí.
          {settled.rejection_code && <span className="block text-sm">Código para soporte: {settled.rejection_code}</span>}
        </p>
      </div>
    );
  }
  return (
    <div className="grid gap-5">
      <Notice ok>Pago recibido. Ya participas en el sorteo.</Notice>
      <Ticket
        label="Tu compra"
        stub={
          <>
            <StubLine label="Boletos" testId="bought-tickets">
              {settled.ticket_ids.length}
            </StubLine>
            <StubLine label="Pagaste">{solesOf(order.cash_amount)}</StubLine>
            <StubLine label="Código del sorteo">
              <span className="select-all">{raffle.raffle_code}</span>
            </StubLine>
          </>
        }
      >
        <div className="grid gap-1">
          <h2 className="text-xl font-bold wrap-anywhere">{raffle.title}</h2>
          <p className="wrap-anywhere text-muted-foreground">{raffle.prize_title}</p>
        </div>
        <p className="text-sm text-muted-foreground">
          La venta termina el {limaDateTime(raffle.ends_at)}. El número de cada boleto todavía no se puede mostrar.
        </p>
      </Ticket>
      {raffle.status === 'ACTIVE' && (
        <Button variant="outline" onClick={again} className="w-full sm:w-auto sm:justify-self-start">
          Comprar más boletos
        </Button>
      )}
    </div>
  );
}
