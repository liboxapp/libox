import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { OrganizerSteps } from '@/components/organizers/organizer-steps';
import type { Organizer, Person } from '@/lib/organizers/api';

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/organizadores/c1',
}));

const staff = (role: string): Person => ({ id: role, name: role, role, verified: false, staff: true });
const OWNER: Person = { id: 'owner', name: 'Rosa', role: 'Titular', verified: true, staff: false };
const COMPLIANCE = staff('Cumplimiento');
const RISK = staff('Riesgo');
const SUPER = staff('Superadministradora');

const SUBMIT = 'Presentar expediente';
const APPROVE = 'Aprobar expediente';
const ACTIVATE = 'Activar organizador';

/** The buttons of the steps that the page offers, and whose turn it says that it is. */
function pageOf(person: Person, known: Partial<Organizer>) {
  const organizer = { client_id: 'c1', display_name: 'Sorteos Rosa', status: 'PENDING_KYB', kyb_status: null, ...known } as Organizer;
  const html = renderToStaticMarkup(createElement(OrganizerSteps, { organizer, person, defaultExpiry: '2027-12-01', earliestExpiry: '2027-01-01' }));
  const buttons = [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(([, label]) => label.replace(/<[^>]+>/g, ''));
  return {
    offered: buttons.filter((label) => [SUBMIT, APPROVE, ACTIVATE].includes(label)),
    turn: html.replace(/<[^>]+>/g, '').match(/Le toca [^.]+\./g) ?? [],
  };
}

// The browser scenario checks the roles against the database: here they are only what the page does with them.
describe('the path of an organizer', () => {
  it.each<[string, Person, Partial<Organizer>, string[], string[]]>([
    ['the owner, before the file', OWNER, { kyb_status: null }, [SUBMIT], []],
    ['Compliance, before the file', COMPLIANCE, { kyb_status: null }, [], ['Le toca al titular del organizador.']],
    ['the owner, with the file to review', OWNER, { kyb_status: 'PENDING' }, [], ['Le toca a Cumplimiento.']],
    ['Compliance, with the file to review', COMPLIANCE, { kyb_status: 'PENDING' }, [APPROVE], []],
    ['Risk, with the file to review', RISK, { kyb_status: 'PENDING' }, [ACTIVATE], ['Le toca a Cumplimiento.']],
    ['a superadministrator, with the file to review', SUPER, { kyb_status: 'PENDING' }, [ACTIVATE], ['Le toca a Cumplimiento.']],
    ['the owner, with the file approved', OWNER, { kyb_status: 'APPROVED' }, [], ['Le toca a Riesgo.']],
    ['Compliance, with the file approved', COMPLIANCE, { kyb_status: 'APPROVED' }, [], ['Le toca a Riesgo.']],
    ['Risk, with the file approved', RISK, { kyb_status: 'APPROVED' }, [ACTIVATE], []],
    ['a superadministrator, with the file approved', SUPER, { kyb_status: 'APPROVED' }, [ACTIVATE], []],
  ])('offers %s only what is theirs, and says whose turn it is', (_who, person, known, offered, turn) => {
    expect(pageOf(person, known)).toEqual({ offered, turn });
  });

  // The service would take another file from the owner, and the page does not offer it yet.
  it.each(['REJECTED', 'EXPIRED'])('does not say that it is for the staff when the file is %s', (kyb_status) => {
    expect(pageOf(OWNER, { kyb_status }).turn).toEqual([]);
  });

  it.each(['ACTIVE', 'SUSPENDED', 'FROZEN', 'CLOSED'])('asks nobody for anything when the organizer is %s', (status) => {
    for (const person of [OWNER, COMPLIANCE, RISK]) {
      expect(pageOf(person, { status, kyb_status: 'APPROVED' })).toEqual({ offered: [], turn: [] });
    }
  });
});
