'use client';

import { startTransition, useActionState, useState, type ReactNode } from 'react';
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
  isLive,
  isStuck,
  MAYBE_DONE,
  PAID,
  purchasePath,
  RESERVED,
  STUCK,
  takesPayment,
  whyBlocked,
  type Order,
  type PendingDocument,
  type PublishedRaffle,
  type PurchaseStep,
  type StepResult,
} from '@/lib/raffles/raffle';
import { keepAttempt, useAttempt } from '@/lib/raffles/tab';
import { cn } from '@/lib/utils';
import { AnswerTo, Checkbox, Details, focusNextStep, isWebThere, StepForm, takeDueFocus, TermsText, type Answer } from './step-parts';
import { StubLine, Ticket, TicketNumbers } from './ticket';

const ticketsText = (quantity: number | string) => `${quantity} ${Number(quantity) === 1 ? 'boleto' : 'boletos'}`;

type Props = {
  raffle: PublishedRaffle;
  person: Person;
  /** Of this person in this raffle, the last one first. */
  orders: Order[];
  /** What is left to accept, or why it cannot be told. */
  documents: PendingDocument[] | string;
  isOnSale: boolean;
};

export function PurchasePath({ raffle, person, orders, documents, isOnSale }: Props) {
  const router = useRouter();
  const id = raffle.raffle_id;
  const last = orders.at(0);
  const live = orders.find(isLive);
  const stuck = orders.filter(isStuck);

  /** An order that was sent. Once the database has it, nothing is left to find out. */
  const kept = useAttempt(id, person.id);
  const isFound = orders.some(({ order_trace_id }) => order_trace_id === kept?.trace);
  const attempt = isFound ? null : kept;

  const [identity, registerIdentity] = useActionState(registerIdentityResult, null);
  const [answered, dispatch, pending] = useActionState(
    async (previous: Answer | null, { step, formData }: { step: PurchaseStep; formData: FormData }): Promise<Answer> => {
      const take = (sent: Partial<Parameters<typeof takePurchaseStep>[1]>) =>
        // The answer can also be lost between the browser and the web.
        takePurchaseStep(step, { raffle_id: id, ...sent }, formData).catch(async (): Promise<StepResult> => {
          if (await isWebThere()) router.refresh();
          return { ok: false, message: MAYBE_DONE, fate: 'lost' };
        });
      const answerWith = (result: StepResult) => ({ turn: (previous?.turn ?? 0) + 1, step, ...result });

      if (step === 'documents') return answerWith(await take({ documents: typeof documents === 'string' ? [] : documents }));
      if (step === 'pay') return answerWith(await take({ order_id: live?.order_id }));

      // Kept before sending it: if the answer is lost, the same key asks for the same order.
      const now = attempt ?? {
        key: crypto.randomUUID(),
        trace: crypto.randomUUID(),
        quantity: String(formData.get('quantity') ?? '').trim(),
      };
      keepAttempt(id, person.id, now);
      const result = await take({ attempt: now });
      keepAttempt(id, person.id, attemptAfter(result.fate, now, attempt));
      return answerWith(result);
    },
    null,
  );
  /** What nobody knew then, the page may know now. */
  const isKnown = answered?.fate === 'lost' && answered.step === 'reserve' && isFound;
  const answer = isKnown ? { ...answered, ok: true, message: RESERVED } : answered;

  /** What is being sent had been sent before: the page goes on showing it. */
  const [isAgain, setIsAgain] = useState(false);
  /** The purchase after which another one was asked for. */
  const [after, setAfter] = useState<string | null>(null);
  const form = (step: PurchaseStep) => ({
    send: (formData: FormData) => {
      setIsAgain(attempt !== null);
      startTransition(() => dispatch({ step, formData }));
    },
    sending: pending,
    blocked: pending,
  });
  const said = (step: PurchaseStep) => <AnswerTo answer={answer} steps={[step]} />;
  const hasJustPaid = answer?.step === 'pay';

  const problems = stuck.map((order) => (
    <Stuck key={order.order_id} order={order} focus={hasJustPaid} code={hasJustPaid ? answer.code : undefined} />
  ));
  const ticketsLink = orders.some(({ purchase_state }) => purchase_state === 'PAID') && <TicketsLink />;
  if (!live) {
    // Buying again is not offered to whoever paid and got nothing.
    if (stuck.length > 0) {
      return (
        <div className="grid gap-8">
          {problems}
          {ticketsLink}
        </div>
      );
    }
    if (last?.purchase_state === 'PAID' && after !== last.order_id && !attempt) {
      const buyMore = () => {
        focusNextStep();
        setAfter(last.order_id);
      };
      return (
        <Bought raffle={raffle} order={last} buyMore={isOnSale ? buyMore : undefined}>
          {hasJustPaid && <Notice ok>{PAID}</Notice>}
        </Bought>
      );
    }
    if (!isOnSale) return said('pay');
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
                {reason === 'REACEPTACION_REQUERIDA' && (
                  <span className="block font-normal text-muted-foreground">Cambió desde que lo aceptaste.</span>
                )}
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
      {raffle.terms && (
        <Details summary="Leer las bases">
          <TermsText>{raffle.terms.content}</TermsText>
        </Details>
      )}
      {/* After a reload the answer is gone, and the attempt is still there. */}
      {isLost && answer?.step !== 'reserve' ? <Notice>{MAYBE_DONE}</Notice> : said('reserve')}
    </StepForm>
  );

  const payStep = ({ quantity, cash_amount, reserved_until, purchase_state }: Order) => {
    if (!takesPayment(raffle.status)) {
      return (
        <Notice>
          Tienes {ticketsText(quantity)} sin pagar, y este sorteo no admite pagos ahora.
        </Notice>
      );
    }
    return (
      <StepForm
        {...form('pay')}
        name="Pago"
        hint="Aquí no hay pasarela de pago: al pulsar se simula que el cobro entró."
        submit={`Pagar ${solesOf(cash_amount)}`}
      >
        <p className="font-medium">
          {ticketsText(quantity)}, {solesOf(cash_amount)}
          <span className="block text-sm font-normal text-muted-foreground">
            {purchase_state === 'PAYMENT_OPEN'
              ? 'El cobro ya se abrió y no consta que entrara. Al pagar se sigue con ese mismo.'
              : reserved_until && `Reservados hasta las ${limaTime(reserved_until)}.`}
          </span>
        </p>
        {said('pay')}
      </StepForm>
    );
  };

  return (
    <div className="grid gap-8">
      {problems}
      {!live && hasJustPaid && said('pay')}
      {!live && !hasJustPaid && last?.purchase_state === 'RESERVATION_EXPIRED' && (
        <p className="text-muted-foreground">
          Tu reserva de {ticketsText(last.quantity)} venció sin pagarse, y no se cobró nada. Puedes empezar otra.
        </p>
      )}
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
      {ticketsLink}
    </div>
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

function Bought({ raffle, order, buyMore, children }: { raffle: PublishedRaffle; order: Order; buyMore?: () => void; children: ReactNode }) {
  const { ticket_numbers: numbers, tickets_in_force: count } = order;
  return (
    <div className="grid gap-5">
      {children}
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
