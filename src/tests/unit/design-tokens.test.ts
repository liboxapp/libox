import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cn } from '@/lib/utils';

/*
 * The stylesheet against the design system (L4). The values are read from the canon and not copied
 * here: when a new version of the tokens is issued, this is what says which ones changed.
 */
const ROOT = path.resolve(__dirname, '../../..');
const CANON = path.join(ROOT, 'docs/linea-base/ARTEFACTOS');
const versionOf = (name: string) => Number(/^libox-design-tokens-L4-V(\d+)\.json$/.exec(name)?.[1] ?? 0);
const latest = readdirSync(CANON).sort((a, b) => versionOf(b) - versionOf(a))[0];
const L4 = JSON.parse(readFileSync(path.join(CANON, latest), 'utf8'));
const CSS = readFileSync(path.join(ROOT, 'src/app/globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** What a property is declared as, the nth time. The desktop scale is the second time of each size. */
const declared = (name: string, nth = 0) =>
  [...CSS.matchAll(new RegExp(`(?<![\\w-])${name}:\\s*([^;]+);`, 'g'))][nth]?.[1].trim();

/** Follows `var(--x)` down to the value. */
function resolved(name: string): string {
  const value = declared(name);
  if (value === undefined) throw new Error(`${name} is not declared in globals.css`);
  const next = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  return next ? resolved(next) : value;
}

const plain = (value: string) => value.toLowerCase().replace(/\s+/g, '').replace(/(?<=[(,])0\./g, '.');
const px = (rem?: string) => Math.round(parseFloat(rem ?? 'NaN') * 16 * 100) / 100;
const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: string, other: string) {
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

describe('the colors are the ones of the design system', () => {
  const colors: [string, string][] = [
    ...Object.entries<string>(L4.brand).map(([name, hex]): [string, string] => [`--brand-${name}`, hex]),
    ...Object.entries<string>(L4.text).map(([name, hex]): [string, string] => [`--ink-${kebab(name)}`, hex]),
    ...['canvas', 'attraction', 'card', 'border'].map((name): [string, string] => [`--surface-${name}`, L4.surface[name]]),
    ...Object.entries<{ text: string; bg: string }>(L4.state).flatMap(([name, { text, bg }]): [string, string][] => [
      [`--state-${name}-text`, text],
      [`--state-${name}-bg`, bg],
    ]),
    ['--pool-track', L4.components.PoolProgress.track],
    ['--ring', L4.focus.ring.color],
  ];

  it.each(colors)('%s is %s', (name, hex) => {
    expect(resolved(name).toLowerCase()).toBe(hex.toLowerCase());
  });

  it.each(['brand', 'hero'])('the %s gradient', (name) => {
    expect(plain(resolved(`--gradient-${name}`))).toBe(plain(L4.gradient[name]));
  });
});

describe('text can be read on what it is written on', () => {
  /* What the screens put together, by the names the screens use. */
  const pairs: [string, string][] = [
    ['--foreground', '--background'],
    ['--foreground', '--card'],
    ['--foreground', '--muted'],
    ['--foreground', '--surface-attraction'],
    ['--muted-foreground', '--background'],
    ['--muted-foreground', '--card'],
    ['--secondary-foreground', '--background'],
    ['--secondary-foreground', '--card'],
    ['--secondary-foreground', '--secondary'],
    ['--secondary-foreground', '--surface-attraction'],
    ['--primary', '--background'],
    ['--primary', '--card'],
    ['--primary', '--secondary'],
    ['--primary', '--surface-attraction'],
    ['--primary-foreground', '--primary'],
    ['--ink-on-dark', '--brand-navy'],
    ['--destructive', '--card'],
    ...Object.keys(L4.state).map((name): [string, string] => [`--state-${name}-text`, `--state-${name}-bg`]),
  ];

  it.each(pairs)('%s on %s reaches 4.5:1', (text, surface) => {
    expect(contrast(resolved(text), resolved(surface))).toBeGreaterThanOrEqual(4.5);
  });

  /* WCAG 1.4.11: what tells a control apart, and the ring that says where the focus is. */
  it.each([
    ['--input', '--card'],
    ['--input', '--background'],
    ['--ring', '--background'],
    ['--ring', '--card'],
    ['--ring', '--surface-attraction'],
    ['--brand-purple', '--pool-track'],
  ])('%s on %s reaches 3:1', (line, surface) => {
    expect(contrast(resolved(line), resolved(surface))).toBeGreaterThanOrEqual(3);
  });
});

describe('type, shape and depth', () => {
  const scale = Object.entries<{ mobile: number[]; desktop: number[]; weight: number }>(L4.typography.scale);

  it.each(scale)('the size «%s» on a phone and on a desktop', (name, { mobile, desktop, weight }) => {
    const token = `--text-${kebab(name)}`;
    expect([0, 1].map((nth) => [px(declared(token, nth)), px(declared(`${token}--line-height`, nth))])).toEqual([
      mobile,
      desktop,
    ]);
    expect(declared(`${token}--font-weight`)).toBe(String(weight));
  });

  it.each(Object.entries<number>(L4.typography.weights))('the weight «%s»', (name, weight) => {
    expect(declared(`--font-weight-${name === 'regular' ? 'normal' : name}`)).toBe(String(weight));
  });

  it.each(['sm', 'md', 'lg', 'xl'])('the radius «%s»', (name) => {
    expect(px(declared(`--radius-${name}`))).toBe(L4.radius[name]);
  });

  it.each(['card', 'hover', 'decision'])('the shadow «%s»', (name) => {
    expect(plain(declared(`--shadow-${name}`) ?? '')).toBe(plain(L4.shadow[name]));
  });
});

describe('the screens only use the design system', () => {
  const files = ['src/app', 'src/components'].flatMap((folder) =>
    readdirSync(path.join(ROOT, folder), { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.tsx'))
      .map((name) => path.join(folder, name)),
  );
  /** Every match, with its file, for the failure to say where to look. */
  const found = (pattern: RegExp, except: string[] = []) =>
    files
      .filter((file) => !except.includes(file))
      .flatMap((file) => [...readFileSync(path.join(ROOT, file), 'utf8').matchAll(pattern)].map(([text]) => `${file}: ${text}`));

  it('looks at every screen', () => {
    expect(files.length).toBeGreaterThan(30);
  });

  it('has no size outside the scale', () => {
    expect(found(/(?<![\w-])text-(xs|sm|base|lg|xl|\dxl|\[0\.\d+rem\])(?![\w-])/g)).toEqual([]);
  });

  it('keeps ExtraBold for the wordmark, which is a drawing', () => {
    expect(found(/(?<![\w-])font-(extrabold|black|heading|\[[^\]]+\])/g)).toEqual([]);
  });

  it('has no color written by hand, except in the logo', () => {
    expect(found(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b(?=['";])/gi, ['src/components/libox-logo.tsx'])).toEqual([]);
  });

  it('has no focus ring of its own', () => {
    expect(found(/ring-ring\/\d+|focus-visible:ring-(\d|\[)[^\s'"]*/g)).toEqual([]);
  });
});

/* tailwind-merge takes an unknown `text-…` for a color, and would drop the size before a real one. */
describe('cn knows the scale', () => {
  it('keeps a size and a color together', () => {
    expect(cn('text-h1', 'text-primary')).toBe('text-h1 text-primary');
  });

  it('lets the last size win', () => {
    expect(cn('text-caption', 'text-body-strong')).toBe('text-body-strong');
  });

  it('lets the last shadow win', () => {
    expect(cn('shadow-decision', 'shadow-card')).toBe('shadow-card');
  });
});
