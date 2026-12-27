'use client';

import { startTransition, useActionState, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { registerIdentityResult } from '@/app/organizadores/actions';
import { takePurchaseStep } from '@/app/organizadores/sorteos/actions';
import { Notice, TextField } from '@/components/organizers/form-parts';
import { IdentityForm } from '@/components/organizers/sign-up-forms';
import { StepList } from '@/components/organizers/step-list';
import { Button, buttonVariants } from '@/components/ui/button';
import type { Person } from '@/lib/organizers/api';
import { ticketsPage } from '@/lib/organizers/copy';
import { limaDateTime, limaTime, solesOf } from '@/lib/organizers/raffle-draft';
import {
  attemptAfter,
  canAccept,
  howItEnded,
  isLive,
  isQuantity,
  isSelling,
  isStuck,
  MAYBE_DONE,
  outcomeOf,
  purchasePath,
  RESERVED,
  STUCK,
  takesPayment,
  ticketsText,
  whyBlocked,
  type Order,
  type PendingDocument,
  type PublishedRaffle,
  type PurchaseStep,
  type StepResult,
} from '@/lib/raffles/raffle';
import { keepAttempt, useAttempt } from '@/lib/raffles/tab';
import { cn } from '@/lib/utils';
import { AnswerTo, ChangedSince, Checkbox, Details, focusNextStep, isWebThere, StepForm, takeDueFocus, TermsText, type Answer } from './step-parts';
import { StubLine, Ticket, TicketNumbers } from './ticket';

type Props = {
  raffle: PublishedRaffle;
  person: Person;
  /** Of this person in this raffle, the last one first. */
  orders: Order[];
  /** What is left to accept, or why it cannot be told. */
  documents: PendingDocument[] | string;
  /** When the page was read, for the server and the browser to say the same. */
  now: string;
};

/** What nobody knew when it was answered, the orders of the page may know now. */
function settled(answer: Answer | null, orders: Order[], trace?: string): Answer | null {
  if (answer?.fate !== 'lost') return answer;
  const known = (result: StepResult) => ({ ...answer, fate: undefined, code: undefined, ...result });
  if (answer.step === 'reserve') {
    return orders.some(({ order_trace_id }) => order_trace_id === trace) ? known({ ok: true, message: RESERVED }) : answer;
  }
  const order = orders.find(({ order_id }) => order_id === answer.order);
  return order && !isLive(order) ? known(outcomeOf(order)) : answer;
}

export function PurchasePath({ raffle, person, orders, documents, now }: Props) {
  const router = useRouter();
  const id = raffle.raffle_id;
  const isOnSale = isSelling(raffle, new Date(now));
  const isPayable = (order: Order) => takesPayment(raffle, order, new Date(now));

  const lives = orders.filter(isLive);
  const live = lives.find(isPayable) ?? lives.at(0);
  const stuck = orders.filter(isStuck);
  const bought = orders.find(({ purchase_state }) => purchase_state === 'PAID');
  const last = orders.at(0);

  /** An order that was sent. Once the database has it, nothing is left to find out. */
  const kept = useAttempt(id, person.id);
  const isFound = orders.some(({ order_trace_id }) => order_trace_id === kept?.trace);
  const attempt = isFound ? null : kept;

  const [identity, registerIdentity] = useActionState(registerIdentityResult, null);
  const [answered, dispatch, pending] = useActionState(
    async (previous: Answer | null, { step, formData, order }: { step: PurchaseStep; formData: FormData; order?: string }): Promise<Answer> => {
      const take = (sent: Partial<Parameters<typeof takePurchaseStep>[1]>) =>
        // The answer can also be lost between the browser and the web.
        takePurchaseStep(step, { raffle_id: id, ...sent }, formData).catch(async (): Promise<StepResult> => {
          if (await isWebThere()) router.refresh();
          return { ok: false, message: MAYBE_DONE, fate: 'lost' };
        });
      const answerWith = (result: StepResult) => ({ turn: (previous?.turn ?? 0) + 1, step, order, ...result });

      if (step === 'documents') return answerWith(await take({ documents: typeof documents === 'string' ? [] : documents }));
      if (step === 'pay') return answerWith(await take({ order_id: order }));

      // Kept before sending it: if the answer is lost, the same key asks for the same order.
      const sending = attempt ?? {
        key: crypto.randomUUID(),
        trace: crypto.randomUUID(),
        quantity: String(formData.get('quantity') ?? '').trim(),
      };
      // What is no quantity is refused without being sent, and there is nothing to ask for again.
      const isKept = isQuantity(sending.quantity);
      if (isKept) keepAttempt(id, person.id, sending);
      const result = await take({ attempt: sending });
      if (isKept) keepAttempt(id, person.id, attemptAfter(result.fate, sending, attempt));
      return answerWith(result);
    },
    null,
  );
  const answer = settled(answered, orders, kept?.trace);

  /** What is being sent had been sent before: the page goes on showing it. */
  const [isAgain, setIsAgain] = useState(false);
  /** The purchase after which another one was asked for. */
  const [after, setAfter] = useState<string | null>(null);
  const form = (step: PurchaseStep, order?: string) => ({
    send: (formData: FormData) => {
      setIsAgain(attempt !== null);
      startTransition(() => dispatch({ step, formData, order }));
    },
    sending: pending,
    blocked: pending,
  });
  const said = (step: PurchaseStep) => <AnswerTo answer={answer} steps={[step]} />;

  /** The payment that was just answered, unless its own form is still there to say it. */
  const paying = answer?.step === 'pay' && answer.order !== live?.order_id ? answer : null;
  const isOfPaying = ({ order_id }: Order) => order_id === paying?.order;
  const ended = !live && last && !isOfPaying(last) ? howItEnded(last) : null;
  const told = (paying || stuck.length > 0 || ended) && (
    <>
      {paying && !stuck.some(isOfPaying) && said('pay')}
      {stuck.map((order) => (
        <Stuck key={order.order_id} order={order} focus={isOfPaying(order)} code={isOfPaying(order) ? paying?.code : undefined} />
      ))}
      {ended && <p className="text-muted-foreground">{ended}</p>}
    </>
  );

  // Buying again is not offered to whoever paid and got nothing.
  const canBuy = isOnSale && stuck.length === 0;
  const isBuying = canBuy && (!bought || after === bought.order_id || attempt !== null);
  if (!live && !isBuying) {
    const buyMore = () => {
      focusNextStep();
      setAfter(bought?.order_id ?? null);
    };
    const isUnfound = answer?.step === 'reserve' && answer.fate === 'lost';
    return (
      <div className="grid gap-8">
        {told}
        {isUnfound ? <Notice>La venta terminó, y tu reserva no consta. No se cobró nada.</Notice> : !answer?.ok && said('reserve')}
        {bought && <Bought raffle={raffle} order={bought} buyMore={canBuy ? buyMore : undefined} />}
      </div>
    );
  }

  const isUnread = typeof documents === 'string';
  const blocked = isUnread ? [] : documents.filter((document) => !canAccept(document));
  const path = purchasePath({
    verified: person.verified,
    accepted: !isUnread && documents.length === 0,
    reserved: live !== undefined,
  });
  const step = path.find(({ state }) => state === 'current')?.id;
  const isLost = attempt !== null && (!pending || isAgain);

  const documentsStep = () => {
    if (isUnread) return <Notice>{documents}</Notice>;
    if (blocked.length > 0) return blocked.map((document) => <Notice key={document.document_code}>{whyBlocked(document)}</Notice>);
    return (
      <StepForm
        {...form('documents')}
        name="Documentos"
        hint="Son documentos de ensayo: el texto definitivo lo escribe el abogado."
        submit={documents.length === 1 ? 'Aceptar documento' : 'Aceptar documentos'}
      >
        <div>
          {documents.filter(canAccept).map(({ version_id, title, reason }) => (
            <Checkbox key={version_id} name={version_id}>
              <span>
                Acepto «{title}».
                {reason === 'REACEPTACION_REQUERIDA' && <ChangedSince />}
              </span>
            </Checkbox>
          ))}
        </div>
        {said('documents')}
      </StepForm>
    );
  };

  const reserveStep = () => (
    <StepForm
      {...form('reserve')}
      name="Boletos"
      hint={`Cada boleto cuesta ${solesOf(raffle.ticket_price)}. La venta termina el ${limaDateTime(raffle.ends_at)}.`}
      submit={isLost ? 'Enviar la misma compra' : 'Reservar boletos'}
    >
      {isLost ? (
        <p className="font-medium">{ticketsText(attempt.quantity)}</p>
      ) : (
        <TextField name="quantity" label="¿Cuántos boletos?" inputMode="numeric" defaultValue="1" className="sm:w-28" />
      )}
      <Conditions raffle={raffle} />
      {raffle.terms && (
        <Details summary="Leer las bases">
          <TermsText>{raffle.terms.content}</TermsText>
        </Details>
      )}
      {/* After a reload the answer is gone, and the attempt is still there. */}
      {isLost && answer?.step !== 'reserve' ? <Notice>{MAYBE_DONE}</Notice> : !answer?.ok && said('reserve')}
    </StepForm>
  );

  const payStep = (order: Order) => {
    const { order_id, quantity, cash_amount, reserved_until } = order;
    const isOpen = order.purchase_state === 'PAYMENT_OPEN';
    if (!isPayable(order)) {
      return (
        <Notice>
          {isOpen
            ? `Abriste un cobro de ${solesOf(cash_amount)} por ${ticketsText(quantity)} y sigue sin resolver. Pagarlo ahora ya no daría los boletos.`
            : `Tienes ${ticketsText(quantity)} sin pagar, y este sorteo no admite pagos ahora.`}
        </Notice>
      );
    }
    return (
      <StepForm
        // The key: what was answered to one is not for the next.
        key={order_id}
        {...form('pay', order_id)}
        name="Pago"
        hint="Aquí no hay pasarela de pago: al pulsar se simula que el cobro entró."
        submit={`Pagar ${solesOf(cash_amount)}`}
      >
        <p className="font-medium">
          {ticketsText(quantity)}, {solesOf(cash_amount)}
          <span className="block text-sm font-normal text-muted-foreground">
            {isOpen
              ? 'El cobro ya se abrió y no consta que entrara. Al pagar se sigue con ese mismo.'
              : reserved_until && `Reservados hasta las ${limaTime(reserved_until)}.`}
            {bought && ' Es otra compra, aparte de la que ya pagaste.'}
            {lives.length > 1 && ' Tienes además otra reserva sin pagar en este sorteo.'}
          </span>
        </p>
        {!paying && said('pay')}
      </StepForm>
    );
  };

  return (
    <div className="grid gap-8">
      {told}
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
          documents: step === 'documents' ? documentsStep() : said('documents'),
          reserve: step === 'reserve' ? reserveStep() : said('reserve'),
          pay: live && payStep(live),
        }}
      />
      {bought && <TicketsLink />}
    </div>
  );
}

/** What a person has to know before paying. What the prize costs to receive is not known, and that is said. */
function Conditions({ raffle }: { raffle: PublishedRaffle }) {
  const { total_tickets, tickets_sold, claim_sla_days: claim, delivery_sla_days: delivery } = raffle;
  const days = (count: number) => `${count} ${count === 1 ? 'día' : 'días'}`;
  const facts = [
    ['Boletos', `${total_tickets} en total, ${tickets_sold} ${tickets_sold === 1 ? 'vendido' : 'vendidos'}.`],
    ['Si ganas', `Tienes ${days(claim)} para reclamar el premio. La entrega puede tardar ${days(delivery)}.`],
    ['Si nadie lo reclama', raffle.unclaimed_route === 'REDRAW' ? 'Se sortea otra vez.' : 'El sorteo se cancela.'],
    ['Envío', raffle.shipping_paid_by === 'CLIENT' ? 'Lo paga el organizador.' : 'Lo paga quien gana. Aquí todavía no se informa cuánto cuesta.'],
  ];
  return (
    <dl className="grid gap-3 text-sm sm:grid-cols-2 sm:gap-x-6">
      {facts.map(([name, fact]) => (
        <div key={name}>
          <dt className="text-muted-foreground">{name}</dt>
          <dd className="font-medium">{fact}</dd>
        </div>
      ))}
    </dl>
  );
}

function TicketsLink() {
  return (
    <Link href={ticketsPage()} className={cn(buttonVariants({ variant: 'outline' }), 'w-full border-muted-foreground/40 bg-card sm:w-auto sm:justify-self-start')}>
      Ver mis boletos
    </Link>
  );
}

/** Money that came in without a ticket is said as it is, however long ago it was. */
function Stuck({ order, focus, code }: { order: Order; focus: boolean; code?: string }) {
  return (
    <div className="grid gap-4">
      <Notice focus={focus}>{STUCK}</Notice>
      <p className="text-muted-foreground">
        Entraron {solesOf(order.cash_amount)} por {ticketsText(order.quantity)}. La devolución todavía no se puede hacer
        desde aquí.
        <span className="block text-sm wrap-anywhere">
          Compra para soporte: <span className="select-all">{order.order_id}</span>
        </span>
        {code && <span className="block text-sm">Código: {code}</span>}
      </p>
    </div>
  );
}

function Bought({ raffle, order, buyMore }: { raffle: PublishedRaffle; order: Order; buyMore?: () => void }) {
  const { ticket_numbers: numbers, tickets_in_force: count } = order;
  return (
    <div className="grid gap-5">
      <Ticket
        label="Tu compra"
        stub={
          <>
            <StubLine label="Boletos" testId="bought-tickets">
              {count}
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
          {raffle.prize && <p className="wrap-anywhere text-muted-foreground">{raffle.prize.title}</p>}
        </div>
        <TicketNumbers label={count === 1 ? 'Tu número' : 'Tus números'} numbers={numbers} />
        <p className="text-sm text-muted-foreground">
          Cierre de la venta: {limaDateTime(raffle.ends_at)}.
          {count > numbers.length && ` Aquí se ven los primeros ${numbers.length} de ${count} números.`}
        </p>
      </Ticket>
      <div className="flex flex-wrap gap-3">
        <TicketsLink />
        {buyMore && (
          <Button variant="outline" onClick={buyMore} className="w-full border-muted-foreground/40 bg-card sm:w-auto">
            Comprar más boletos
          </Button>
        )}
      </div>
    </div>
  );
}
