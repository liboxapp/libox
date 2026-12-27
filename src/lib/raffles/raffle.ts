import type { Money, Person, RaffleAccounts } from '@/lib/organizers/api';
import type { PathStep } from '@/lib/organizers/copy';

/*
 * What is known of a raffle, and what comes next. The application cannot read raffles, orders or
 * tickets, so this is what each answer of the service said, kept by the tab. The database checks
 * again everything that goes back to it.
 */

export type RaffleStatus = 'DRAFT' | 'PENDING_VALUATION' | 'PENDING_LEGAL' | 'PENDING_APPROVAL' | 'ACTIVE';
export type Minimum = { tickets: number; amount: Money };
export type Reference = { id: string; source_name: string; price: Money };

/** What waits to be done. The valuation takes two: approving the value and letting the raffle through. */
export type Stage = 'terms' | 'affidavit' | 'submit' | 'valuation' | 'valuation_gate' | 'legal' | 'publish';
/** What a person sends. Within the valuation, a price or the decision. */
export type RaffleStep = Exclude<Stage, 'valuation'> | 'reference' | 'decision';

/** A step that was sent, with what was typed in its form. */
export type Attempt = { step: RaffleStep; fields: Record<string, string> };

export type Raffle = RaffleAccounts & {
  /** One for the whole raffle. */
  trace_id: string;
  title: string;
  prize_title: string;
  declared_value: Money;
  ticket_price: Money;
  ends_at: string;
  organizer: string;
  /** The person who created it. */
  owner: string;
  status: RaffleStatus;
  /** Byte for byte as they were sent: publishing compares them. */
  terms?: string;
  affidavit?: boolean;
  valuation?: { id: string; band: string };
  references?: Reference[];
  decision?: { outcome: string; minimum: Minimum | null };
  /** Kept before it is sent, and until there is an answer. Meanwhile it can only be sent as it was. */
  attempt?: Attempt | null;
};

export type Purchase = {
  rules?: boolean;
  /** Kept before it is sent, and until there is an answer: the same key never makes two orders. */
  attempt?: { key: string; trace: string; quantity: string } | null;
  order?: { order_id: string; quantity: number; cash_amount: Money; reserved_until: string | null; trace: string };
  /** Of the payment. Kept before charging it, for the same one to be sent again. */
  reference?: string;
  settled?: { applied: boolean; rejection_code: string | null; ticket_ids: string[] };
};

/** `lost`: nobody knows whether it was done. `unsent`: it never went out. Otherwise there is an answer. */
export type Fate = 'lost' | 'unsent';

/** What a step answers. `learned` goes over what was known, also when the step failed halfway. */
export type StepResult<Known> = {
  ok: boolean;
  message: string;
  code?: string;
  fate?: Fate;
  learned?: Partial<Known>;
};

/** The attempt to keep once `now` was sent, when `before` was waiting for an answer. */
export function attemptAfter<A, B>(fate: Fate | undefined, now: A, before: B): A | NonNullable<B> | null {
  if (fate === 'lost') return now;
  return fate === 'unsent' ? (before ?? null) : null;
}

/** For a step that can be sent again as it was. */
export const MAYBE_DONE = 'No llegó la respuesta, y puede que ya esté hecho. Vuelve a enviarlo: no se hará dos veces.';

export const NOT_CHARGED = 'No llegó la respuesta, y todavía no se cobró nada. Vuelve a intentarlo.';

/** The database gives the same raffle back to the same request, and refuses another with its address. */
export const MAYBE_CREATED =
  'No llegó la respuesta, y puede que el sorteo ya exista. Vuelve a enviarlo sin cambiar nada.';

const OUTCOME_APPROVED = 'APPROVED';
/** The only band that the service can approve. */
export const BAND_APPROVABLE = 'V1';

export function currentStep({ status, terms, affidavit, decision, attempt }: Raffle): Stage | null {
  switch (status) {
    case 'DRAFT':
      // Publishing compares the text: until it is known which one the database has, nothing goes on.
      if (terms === undefined || attempt?.step === 'terms') return 'terms';
      return affidavit ? 'submit' : 'affidavit';
    case 'PENDING_VALUATION':
      return decision?.outcome === OUTCOME_APPROVED ? 'valuation_gate' : 'valuation';
    case 'PENDING_LEGAL':
      return 'legal';
    case 'PENDING_APPROVAL':
      return 'publish';
    case 'ACTIVE':
      return null;
  }
}

/** Why this raffle cannot go on, if it cannot. */
export function deadEnd({ valuation, decision }: Raffle): string | null {
  if (valuation && valuation.band !== BAND_APPROVABLE) {
    return 'Este premio vale más de S/ 1,000 y hoy no se puede aprobar. Hay que crear otro sorteo.';
  }
  if (!decision || decision.outcome === OUTCOME_APPROVED) return null;
  return decision.outcome === 'PENDING'
    ? 'El valor se aleja de los precios encontrados y pide otra firma, que todavía no se puede dar aquí. Hay que crear otro sorteo.'
    : 'La valoración se rechazó: el valor se aleja demasiado de los precios encontrados. Hay que crear otro sorteo.';
}

const ROLES: Partial<Record<Stage, string>> = {
  valuation: 'Valoración',
  valuation_gate: 'Valoración',
  legal: 'Legal',
  publish: 'Moderación',
};

/** Who takes the step. Whether they may is for the service to say. */
export function whoseTurn(stage: Stage, { owner }: Raffle, people: Person[]): Person | undefined {
  const role = ROLES[stage];
  return people.find((person) => (role ? person.role === role : person.id === owner));
}

function pathOf<Id extends string>(labels: [Id, string][], current: Id | null): PathStep<Id>[] {
  const at = current === null ? labels.length : labels.findIndex(([id]) => id === current);
  return labels.map(([id, label], index) => ({
    id,
    label,
    state: index < at ? 'done' : index === at ? 'current' : 'todo',
  }));
}

export type RafflePathId = 'draft' | Exclude<Stage, 'valuation_gate'>;

export function rafflePath(raffle: Raffle): PathStep<RafflePathId>[] {
  const step = currentStep(raffle);
  return pathOf(
    [
      ['draft', 'Borrador creado'],
      ['terms', 'Bases'],
      ['affidavit', 'Declaración jurada'],
      ['submit', 'Envío a revisión'],
      ['valuation', 'Valoración del premio'],
      ['legal', 'Revisión legal'],
      ['publish', 'Publicación'],
    ],
    step === 'valuation_gate' ? 'valuation' : step,
  );
}

export type PurchasePathId = 'identity' | 'rules' | 'reserve' | 'pay';
/** Paying takes two: opening the payment, and charging it once its reference is kept. */
export type PurchaseStep = Exclude<PurchasePathId, 'identity'> | 'open';

export function purchasePath(verified: boolean, { rules, order, settled }: Purchase): PathStep<PurchasePathId>[] {
  const step = () => {
    if (!verified) return 'identity';
    if (!rules) return 'rules';
    if (!order) return 'reserve';
    return settled ? null : 'pay';
  };
  return pathOf(
    [
      ['identity', 'Identidad'],
      ['rules', 'Reglamento'],
      ['reserve', 'Boletos'],
      ['pay', 'Pago'],
    ],
    step(),
  );
}
