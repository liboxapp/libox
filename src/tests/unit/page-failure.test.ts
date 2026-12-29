import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import AppError from '@/app/error';
import OrganizersError from '@/app/organizadores/error';

const pages = [
  ['of the site', AppError],
  ['of the organizers', OrganizersError],
] as const;

describe.each(pages)('the page %s that broke', (_, page) => {
  const html = renderToStaticMarkup(createElement(page, { error: new Error('secret detail'), retry: () => {} }));

  it('says so, and that what was sent may be done', () => {
    expect(html).toMatch(/<h1[^>]*>Algo falló en esta página<\/h1>/);
    expect(html).toContain('puede que ya esté hecho');
    expect(html).toContain('Volver a cargar');
  });

  it('does not tell what broke', () => {
    expect(html).not.toContain('secret detail');
  });
});

it('leaves a single main landmark in each page', () => {
  const count = (page: typeof AppError) => renderToStaticMarkup(createElement(page, { error: new Error(), retry: () => {} })).split('<main').length - 1;
  // The layout of the organizers has its own.
  expect([count(AppError), count(OrganizersError)]).toEqual([1, 0]);
});
