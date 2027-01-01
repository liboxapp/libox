import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerIdentityResult, signUp, takeStep } from '@/app/organizadores/actions';
import { OrganizerSteps } from '@/components/organizers/organizer-steps';
import { SignUpSteps } from '@/components/organizers/sign-up-forms';
import type { Organizer, Person } from '@/lib/organizers/api';

/** What React keeps of each action, in the order in which a page asks for it, and what is sent with it. */
const kept = vi.hoisted(() => ({ states: [] as unknown[], sends: [] as ((previous: unknown, formData: FormData) => Promise<unknown>)[] }));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useActionState: (action: (previous: unknown, formData: FormData) => Promise<{ state: unknown; turn: number }>) => {
    const at = kept.sends.push((previous, formData) => action({ state: previous, turn: 1 }, formData)) - 1;
    return [{ state: kept.states[at] ?? null, turn: 1 }, vi.fn(), false];
  },
}));

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh }) }));
vi.mock('@/app/organizadores/actions', () => ({ registerIdentityResult: vi.fn(), signUp: vi.fn(), takeStep: vi.fn() }));

const ORGANIZER = { client_id: 'c1', display_name: 'Sorteos Rosa', status: 'PENDING_KYB', kyb_status: 'PENDING' } as Organizer;
const COMPLIANCE = { role: 'Cumplimiento', staff: true } as Person;

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const steps = (known: Partial<Organizer> = {}) =>
  renderToStaticMarkup(createElement(OrganizerSteps, { organizer: { ...ORGANIZER, ...known }, person: COMPLIANCE, defaultExpiry: '2027-12-01', earliestExpiry: '2027-01-01' }));
const signUpPage = (verified: boolean) => renderToStaticMarkup(createElement(SignUpSteps, { verified }));

/** Sends the last form of the page that was drawn. */
const answerTo = (previous: unknown, fields: Record<string, string>) => kept.sends.at(-1)!(previous, form(fields)) as Promise<{ state: unknown; turn: number }>;
const send = async (previous: unknown, fields: Record<string, string>) => (await answerTo(previous, fields)).state;

const webAnswers = (answer: { ok: boolean; redirected?: boolean } | null) =>
  vi.stubGlobal('fetch', vi.fn(() => (answer ? Promise.resolve(answer) : Promise.reject(new TypeError('Failed to fetch')))));

beforeEach(() => {
  kept.states = [];
  kept.sends = [];
  vi.stubGlobal('window', { location: { href: 'http://localhost/organizadores' } });
  webAnswers(null);
  for (const action of [registerIdentityResult, signUp, takeStep]) vi.mocked(action).mockRejectedValue(new TypeError('Failed to fetch'));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const LOST_STEP = { step: 'approve', ok: false, lost: true, message: expect.stringContaining('puede que ya esté hecho') };

describe('a form whose answer gets lost', () => {
  it('keeps what was typed in every step of an organizer, and says that it may be done', async () => {
    steps();
    const activate = { reason: 'Revisado', expiresOn: '' };
    const previous = { step: 'activate', ok: false, message: 'No', typed: { activate } };

    expect(await send(previous, { step: 'approve', reason: 'Completo', expires_on: '2027-12-26' }))
      .toEqual({ ...LOST_STEP, typed: { activate, approve: { reason: 'Completo', expiresOn: '2027-12-26' } } });
  });

  it('keeps the name of the organizer', async () => {
    signUpPage(true);

    expect(await send(null, { display_name: 'Sorteos Rosa' })).toEqual({ message: expect.stringContaining('puede que el organizador ya exista'), displayName: 'Sorteos Rosa' });
  });

  it('keeps the result of the verification', async () => {
    signUpPage(false);

    const lost = await send(null, { result: 'PASS' });
    expect(lost).toMatchObject({ ok: false, message: expect.stringContaining('no sabemos si la verificación') });

    kept.sends = [];
    kept.states = [lost];
    expect(signUpPage(false)).toMatch(/<option value="PASS" selected="">/);
  });

  it('is told again when it gets lost again: a screen reader says nothing of a notice that does not change', async () => {
    signUpPage(false);

    expect(await answerTo(null, { result: 'PASS' })).toMatchObject({ turn: 2 });
  });

  it('reads the page again only when it is there, for not to leave it', async () => {
    steps();
    await send(null, { step: 'approve' });
    // The session is over, and reading the page again would go to the sign-in.
    webAnswers({ ok: true, redirected: true });
    await send(null, { step: 'approve' });
    expect(refresh).not.toHaveBeenCalled();

    webAnswers({ ok: true });
    await send(null, { step: 'approve' });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('does not wait for ever for a network that says nothing', async () => {
    steps();
    await send(null, { step: 'approve' });

    expect(fetch).toHaveBeenCalledWith(window.location.href, { method: 'HEAD', signal: expect.any(AbortSignal) });
  });
});

describe('a form that is answered', () => {
  it('shows the answer', async () => {
    const answer = { step: 'approve', ok: true, message: 'Aprobaste el expediente.', typed: {} };
    vi.mocked(takeStep).mockResolvedValue(answer);
    steps();

    expect(await send(null, { step: 'approve' })).toBe(answer);
    expect(refresh).not.toHaveBeenCalled();
  });

  // Next.js says with an error where to go on: taking it for a lost answer would leave the page there.
  it.each(['NEXT_REDIRECT;replace;/organizadores/c1;303;', 'NEXT_HTTP_ERROR_FALLBACK;404'])('goes on to another page with %s', async (digest) => {
    vi.mocked(signUp).mockRejectedValue(Object.assign(new Error(digest), { digest }));
    signUpPage(true);

    await expect(send(null, { display_name: 'Sorteos Rosa' })).rejects.toMatchObject({ digest });
  });
});

describe('a lost answer, once the page is read again', () => {
  const answered = (step: string) => ({ step, ok: false, lost: true, message: 'Algo falló.', typed: {} });

  it.each<[string, Partial<Organizer>]>([
    ['submit', { kyb_status: 'PENDING' }],
    ['approve', { kyb_status: 'APPROVED' }],
    ['activate', { status: 'ACTIVE', kyb_status: 'APPROVED' }],
  ])('says that %s is done when the organizer shows it', (step, known) => {
    kept.states = [answered(step)];
    const html = steps(known);

    expect(html).toContain('El paso ya consta como hecho.');
    expect(html).not.toContain('Algo falló.');
  });

  it('goes on asking when it is not', () => {
    kept.states = [answered('approve')];

    expect(steps()).toContain('Algo falló.');
  });

  it('says that the identity was verified, and asks for the name', () => {
    kept.states = [{ ok: false, message: 'Algo falló.', result: 'PASS' }];
    const html = signUpPage(true);

    expect(html).toContain('Tu identidad quedó verificada.');
    expect(html).toContain('Nombre comercial');
    expect(html).not.toContain('Algo falló.');
  });
});
