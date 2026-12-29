import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import AppError from '@/app/error';
import OrganizersError from '@/app/organizadores/error';

const pages = [
  ['of the site', AppError],
  ['of the organizers', OrganizersError],
] as const;

/** What the button of the page is given to call, wherever it is. */
function handlersIn(node: ReactNode): unknown[] {
  if (Array.isArray(node)) return node.flatMap(handlersIn);
  if (!isValidElement(node)) return [];
  const { retry, children } = (node as ReactElement<{ retry?: unknown; children?: ReactNode }>).props;
  return [...(retry ? [retry] : []), ...handlersIn(children)];
}

describe.each(pages)('the page %s that broke', (_, page) => {
  const html = renderToStaticMarkup(createElement(page, { error: new Error('secret detail'), retry: () => {} }));

  it('says so, and that what was sent may be done', () => {
    expect(html).toMatch(/<h1[^>]*>Algo falló en esta página<\/h1>/);
    expect(html).toContain('puede que ya esté hecho');
    expect(html).toContain('Volver a cargar');
  });

  it('asks for the page again with what Next.js gives for it', () => {
    const retry = vi.fn();
    expect(handlersIn(page({ error: new Error(), retry }))).toEqual([retry]);
  });

  it('does not tell what broke', () => {
    expect(html).not.toContain('secret detail');
  });
});

it('gives a way out of the page of the site, which has no header', () => {
  expect(renderToStaticMarkup(createElement(AppError, { error: new Error(), retry: () => {} }))).toMatch(/<a[^>]*href="\/#sorteos"[^>]*>Ver los sorteos</);
});

it('leaves a single main landmark in each page', () => {
  const count = (page: typeof AppError) => renderToStaticMarkup(createElement(page, { error: new Error(), retry: () => {} })).split('<main').length - 1;
  // The layout of the organizers has its own.
  expect([count(AppError), count(OrganizersError)]).toEqual([1, 0]);
});
