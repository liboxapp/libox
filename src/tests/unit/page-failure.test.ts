import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import AppError from '@/app/error';
import OrganizersError from '@/app/organizadores/error';
import * as parts from '@/components/page-failure';

const pages = [
  ['of the site', AppError],
  ['of the organizers', OrganizersError],
] as const;

const preventDefault = vi.fn();

/** Presses what reads `label` in the page, which is a tree of the parts of this file. */
function press(label: string, node: ReactNode): void {
  if (Array.isArray(node)) return node.forEach((child) => press(label, child));
  if (!isValidElement(node)) return;
  const { type, props } = node as ReactElement<{ onClick?: () => void; onNavigate?: (event: object) => void; children?: ReactNode }>;
  const part = Object.values(parts).find((each) => each === type) as ((props: object) => ReactNode) | undefined;
  if (part) return press(label, part(props));
  if (props.children === label) return props.onNavigate ? props.onNavigate({ preventDefault }) : props.onClick?.();
  press(label, props.children);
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
    press('Volver a cargar', page({ error: new Error(), retry }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('does not tell what broke', () => {
    expect(html).not.toContain('secret detail');
  });
});

it('gives a way out of the page of the site, which has no header', () => {
  expect(renderToStaticMarkup(createElement(AppError, { error: new Error(), retry: () => {} }))).toMatch(/<a[^>]*href="\/"[^>]*>Ver los sorteos</);
});

// Next.js keeps the error until the path changes, and this link does not change that of the catalog.
it('takes the way out with a full load, not with the navigation of Next.js', () => {
  const assign = vi.fn();
  vi.stubGlobal('window', { location: { assign } });
  press('Ver los sorteos', AppError({ error: new Error(), retry: () => {} }));
  vi.unstubAllGlobals();
  expect(assign).toHaveBeenCalledExactlyOnceWith('/');
  expect(preventDefault).toHaveBeenCalledOnce();
});

it('leaves a single main landmark in each page', () => {
  const count = (page: typeof AppError) => renderToStaticMarkup(createElement(page, { error: new Error(), retry: () => {} })).split('<main').length - 1;
  // The layout of the organizers has its own.
  expect([count(AppError), count(OrganizersError)]).toEqual([1, 0]);
});
