import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from '@/app/page';
import PublicRafflePage, { generateMetadata } from '@/app/sorteos/[slug]/page';

const { jar, request } = vi.hoisted(() => ({ jar: { get: vi.fn() }, request: { host: 'localhost:3000' } }));

vi.mock('next/headers', () => ({ cookies: async () => jar, headers: async () => new Headers(request) }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));

const fetchMock = vi.fn<typeof fetch>();
const answers = (status: number, body: unknown) => fetchMock.mockImplementation(async () => Response.json(body, { status }));
const refuses = (status: number, message: string) => answers(status, { error: { code: 'ERR', message }, trace_id: 't' });

const pen = (amount: string) => ({ amount, currency: 'PEN' });
const RAFFLE = {
  raffle_id: 'r1', raffle_code: 'LBX-202612-AB12C', slug: 'una-bici', title: 'Sorteo de una bici', status: 'ACTIVE', ticket_price: pen('1000'), ends_at: '2099-01-05T23:00:00Z',
  prize: { title: 'Bicicleta', description: null, approved_value: pen('50000') }, terms: null, total_tickets: 100, tickets_sold: 5, tickets_available: 90,
  minimum_tickets: 63, minimum_reached: false, claim_sla_days: 7, delivery_sla_days: 30, unclaimed_route: 'CANCEL', shipping_paid_by: 'WINNER', sale_open: true, payment_open: true, market_open: true,
};

const textOf = (page: ReactElement) => renderToStaticMarkup(page).replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ');
const home = (query: Record<string, string> = {}) => HomePage({ params: Promise.resolve({}), searchParams: Promise.resolve(query) });
const raffleProps = { params: Promise.resolve({ slug: 'una-bici' }), searchParams: Promise.resolve({}) };
const asked = () => fetchMock.mock.calls.map(([url]) => String(url));

beforeEach(() => {
  vi.stubEnv('LIBOX_ENV', 'local');
  vi.stubEnv('RENDER', '');
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('LIBOX_API_URL', 'http://127.0.0.1:9999');
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('the home page', () => {
  it('asks for the first page, and says when there is nothing for sale', async () => {
    answers(200, { items: [], next_cursor: null });
    expect(textOf(await home())).toContain('Ahora no hay sorteos a la venta.');
    expect(asked()).toEqual(['http://127.0.0.1:9999/api/v2/raffles']);
  });

  it('asks for the page that the address says, and gives the way back', async () => {
    answers(200, { items: [RAFFLE], next_cursor: null });
    const text = textOf(await home({ desde: 'abc' }));
    expect(asked()).toEqual(['http://127.0.0.1:9999/api/v2/raffles?cursor=abc']);
    expect(text).toContain('Sorteo de una bici');
    expect(text).toContain('Ver desde el principio');
  });

  it('does not say that there are no raffles when nobody knows', async () => {
    refuses(503, 'El servicio no responde.');
    const text = textOf(await home());
    expect(text).toContain('El servicio no responde.');
    expect(text).not.toMatch(/no hay sorteos|No hay más|Ver desde el principio/);
  });

  it('gives the way back from a page that does not exist', async () => {
    refuses(400, 'Esa página de la lista no existe.');
    const html = renderToStaticMarkup(await home({ desde: 'x' }));
    expect(html).toContain('Esa página de la lista no existe.');
    expect(html).toContain('href="/#sorteos"');
  });
});

describe('the header of the public pages', () => {
  const htmlIn = async (environment: string) => {
    vi.stubEnv('LIBOX_ENV', environment);
    answers(200, { items: [], next_cursor: null });
    return renderToStaticMarkup(await home());
  };

  it.each([
    ['local', true],
    ['sandbox', true],
    ['production', false],
  ])('leads to sign in only where there are people of test: %s', async (environment, leads) => {
    expect((await htmlIn(environment)).includes('href="/ingresar"')).toBe(leads);
  });

  describe('for whoever is signed in', () => {
    const LUIS = { user_id: 'u1', name: 'Luis Mamani', role: 'Titular', staff: false, verified: true };
    /** The header that comes out when the service answers this about the session. */
    const headerFor = async (session: () => Promise<Response>) => {
      fetchMock.mockImplementation(async (url) =>
        String(url).endsWith('/auth/session') ? session() : Response.json({ items: [], next_cursor: null }),
      );
      return /<header[\s\S]*<\/header>/.exec(renderToStaticMarkup(await home()))?.[0] ?? '';
    };
    const isIn = (person: object) => headerFor(async () => Response.json({ ...person, trace_id: 't' }));

    beforeEach(() => jar.get.mockReturnValue({ value: 'token' }));
    afterEach(() => {
      request.host = 'localhost:3000';
    });

    it('says who it is, and leads to their tickets', async () => {
      const header = await isIn(LUIS);
      expect(header).toContain('Luis Mamani');
      expect(header).toContain('href="/organizadores/boletos"');
      expect(header).toContain('Salir');
      expect(header).not.toContain('Ingresar');
    });

    it('does not offer the staff tickets that they cannot have', async () => {
      const header = await isIn({ ...LUIS, name: 'Carmen Salas', staff: true });
      expect(header).toContain('href="/organizadores"');
      expect(header).not.toContain('Mis boletos');
    });

    it.each([
      ['is over', async () => Response.json({ error: { code: 'ERR_AUTH_TOKEN_EXPIRED', message: 'No.' } }, { status: 401 })],
      ['cannot be read', () => Promise.reject(new Error('down'))],
    ])('offers to sign in when the session %s, and shows the page all the same', async (_why, session) => {
      expect(await headerFor(session)).toContain('href="/ingresar"');
    });

    it('does not ask about it without a session, outside the places of test, or for another host', async () => {
      const isAsked = async () => {
        fetchMock.mockClear();
        await isIn(LUIS);
        return asked().some((url) => url.endsWith('/auth/session'));
      };
      expect(await isAsked()).toBe(true);
      request.host = 'evil.example';
      expect(await isAsked()).toBe(false);
      request.host = 'localhost:3000';
      vi.stubEnv('LIBOX_ENV', 'production');
      expect(await isAsked()).toBe(false);
      vi.stubEnv('LIBOX_ENV', 'local');
      jar.get.mockReturnValue(undefined);
      expect(await isAsked()).toBe(false);
    });
  });

  it('says in the sandbox that nothing is real', async () => {
    const warning = 'Entorno de pruebas: nada es real. No escribas datos de personas reales.';
    expect(await htmlIn('sandbox')).toContain(warning);
    expect(await htmlIn('local')).not.toContain('Entorno');
    expect(await htmlIn('production')).not.toContain('Entorno');
  });
});

describe('the address of a raffle', () => {
  it('leads to it, with its name as the title', async () => {
    answers(200, RAFFLE);
    expect(textOf(await PublicRafflePage(raffleProps))).toContain('Comprar boletos');
    expect(await generateMetadata(raffleProps)).toEqual({ title: 'Sorteo de una bici' });
    expect(new Set(asked())).toEqual(new Set(['http://127.0.0.1:9999/api/v2/raffles/una-bici']));
  });

  it('knows what hour it is', async () => {
    answers(200, { ...RAFFLE, ends_at: '2020-01-05T23:00:00Z', sale_open: false, payment_open: false, market_open: false });
    expect(textOf(await PublicRafflePage(raffleProps))).toContain('Venta terminada');
  });

  it('is not found only when the service says so', async () => {
    refuses(404, 'No existe.');
    await expect(PublicRafflePage(raffleProps)).rejects.toThrow('NOT_FOUND');
    refuses(503, 'El servicio no responde.');
    const text = textOf(await PublicRafflePage(raffleProps));
    expect(text).toContain('No pudimos cargar este sorteo');
    expect(text).toContain('El servicio no responde.');
  });
});
