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

/** The body of the first rule that opens like this. */
const rule = (opening: RegExp) => new RegExp(`${opening.source}\\s*\\{([^{}]*)\\}`).exec(CSS)?.[1] ?? '';

/** What a property is inside a rule, followed down to the value. */
function within(body: string, name: string) {
  const value = new RegExp(`(?<![\\w-])${name}:\\s*([^;]+);`).exec(body)?.[1].trim();
  const next = /^var\((--[\w-]+)\)$/.exec(value ?? '')?.[1];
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

  /* What the classes of the screens end up painting. */
  const utilities: [string, string][] = [
    ['background', L4.surface.canvas],
    ['card', L4.surface.card],
    ['popover', L4.surface.card],
    ['border', L4.surface.border],
    ['foreground', L4.text.primary],
    ['card-foreground', L4.text.primary],
    ['popover-foreground', L4.text.primary],
    ['accent-foreground', L4.text.primary],
    ['secondary-foreground', L4.text.secondary],
    ['muted-foreground', L4.text.muted],
    ['input', L4.text.muted],
    ['secondary', L4.state.held.bg],
    ['muted', L4.state.held.bg],
    ['accent', L4.state.held.bg],
    ['primary', L4.brand.purple],
    ['primary-foreground', L4.text.onDark],
    ['navy', L4.brand.navy],
    ['white', L4.brand.white],
    ['destructive', L4.state.danger.text],
    ['ring', L4.focus.ring.color],
    ['pool-track', L4.components.PoolProgress.track],
    ...Object.entries<{ text: string; bg: string }>(L4.state).flatMap(([name, { text, bg }]): [string, string][] => [
      [name, text],
      [`${name}-bg`, bg],
    ]),
  ];

  it.each(utilities)('the class of «%s» paints %s', (name, hex) => {
    expect(resolved(`--color-${name}`).toLowerCase()).toBe(hex.toLowerCase());
  });

  it('has no other color, and not the palette of Tailwind', () => {
    const names = [...CSS.matchAll(/--color-([\w-]+):/g)].map(([, name]) => name);
    expect(names.sort()).toEqual(utilities.map(([name]) => name).sort());
    expect(declared('--color-\\*')).toBe('initial');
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

describe('the two zones', () => {
  const attraction = rule(/\[data-zone='attraction'\]/);

  it('the attraction zone has its own background, and the rest is the canvas', () => {
    expect(within(attraction, '--background')?.toLowerCase()).toBe(L4.surface.attraction.toLowerCase());
    expect(resolved('--background').toLowerCase()).toBe(L4.surface.canvas.toLowerCase());
  });

  it('muted text can be read there: it takes the secondary color', () => {
    expect(contrast(L4.text.muted, L4.surface.attraction)).toBeLessThan(4.5);
    expect(within(attraction, '--muted-foreground')?.toLowerCase()).toBe(L4.text.secondary.toLowerCase());
  });

  it('each one moves at its own pace, and nothing moves for who asks for less', () => {
    expect(within(rule(/:root/), '--motion-hover')).toBe(`${L4.motion.calm.hover}ms`);
    expect(within(attraction, '--motion-hover')).toBe(`${L4.motion.attraction.hover}ms`);
    expect(within(rule(/prefers-reduced-motion: reduce\)\s*\{\s*:root,\s*\[data-zone='attraction'\]/), '--motion-hover')).toBe('0ms');
    expect(declared('--default-transition-duration')).toBe('var(--motion-hover)');
    expect(plain(declared('--default-transition-timing-function') ?? '')).toBe(plain(L4.motion.easing.standard));
  });
});

describe('the focus', () => {
  it('is one outline for everything, as wide and as far as L4 says', () => {
    const { width, offset, style } = L4.focus.ring;
    const focus = rule(/(?<![\w-])(?<!\S):focus-visible/);
    expect(within(focus, 'outline')).toBe(`${width}px ${style} var(--ring)`);
    expect(within(focus, 'outline-offset')).toBe(`${offset}px`);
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

  it('the desktop starts where L4 says', () => {
    const [, from] = /@media \(width >= (\d+)rem\)\s*\{\s*:root\s*\{\s*--text-/.exec(CSS) ?? [];
    expect(px(from)).toBe(L4.breakpoints.lg);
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

  /*
   * The classes that carry a color, a size, a radius or a shadow. What follows the prefix has to be a name of the
   * stylesheet or one of these words, which say how and not which.
   */
  const words = new Set(
    ('transparent current inherit none left center right justify start end wrap nowrap balance pretty ellipsis clip ' +
      'clip-padding origin-border cover contain fixed solid dashed dotted collapse separate full t b l r x y s e').split(' '),
  );
  const namesOf = (family: string) =>
    [...CSS.matchAll(new RegExp(`--${family}-([\\w-]+?)(?:--[\\w-]+)?:`, 'g'))].map(([, name]) => name);
  const colors = namesOf('color');
  const others: Record<string, string[]> = { text: namesOf('text'), shadow: namesOf('shadow'), rounded: namesOf('radius') };
  const painted = /^(text|bg|border|divide|fill|stroke|from|via|to|ring|outline|shadow|accent|caret|decoration|placeholder|rounded)-(.+)$/;

  /** A class without its variants, its `!` and its opacity. */
  const bare = (name: string) => name.replace(/^(?:(?:\[[^\]]*\]|[^:[\]])+:)+/, '').replace(/^[!-]|!$/g, '').replace(/\/\d+$/, '');
  const classes = files.flatMap((file) =>
    readFileSync(path.join(ROOT, file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\/|(?<=\s)\/\/.*$/gm, '')
      .split('\n')
      .flatMap((line) => line.split(/[\s'"`]+/).map((name) => ({ file, line, name }))),
  );
  const isNamed = (name: string) => {
    const [, prefix, value] = painted.exec(bare(name)) ?? [];
    if (!prefix) return true;
    // Only for the fingers: below 16px, iOS zooms the page when a field takes the focus.
    if (name === 'pointer-coarse:text-[1rem]') return true;
    const side = value.replace(/^[tblrxyse]-/, '');
    const names = [...(prefix === 'rounded' ? [] : colors), ...(others[prefix] ?? [])];
    return words.has(value) || /^\d+$/.test(side) || /^offset-\d+$/.test(value) || names.includes(value) || names.includes(side);
  };

  it('reads the classes', () => {
    expect(classes.filter(({ name }) => painted.test(bare(name))).length).toBeGreaterThan(200);
    expect(['text-body', 'hover:text-primary/80', '-outline-offset-2', 'border-t', 'border-l-primary'].filter((name) => !isNamed(name))).toEqual([]);
    const strangers = ['text-sm', 'text-gray-400', 'hover:bg-red-500/20', 'text-[13px]', 'bg-[rgb(255,0,0)]', 'text-(--brand-green)', 'shadow-2xl', 'shadow-lg', 'rounded-3xl', 'rounded-card'];
    expect(strangers.filter(isNamed)).toEqual([]);
  });

  it('has no color, size, radius or shadow outside the stylesheet', () => {
    expect(classes.filter(({ name }) => !isNamed(name)).map(({ file, name }) => `${file}: ${name}`)).toEqual([]);
  });

  it('has no color written by hand, except in the logo', () => {
    const byHand = /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b(?=['";])|(?<![\w-])(?:rgba?|hsla?|hwb|oklch|oklab|lch|lab|color)\(/gi;
    expect(found(byHand, ['src/components/libox-logo.tsx'])).toEqual([]);
  });

  it('keeps ExtraBold for the wordmark, which is a drawing', () => {
    expect(found(/(?<![\w-])font-(?!normal\b|medium\b|semibold\b|bold\b|sans\b)[\w[(-]+/g)).toEqual([]);
  });

  it('does not thin a state color, which was measured as it is', () => {
    const states = `(?:${[...Object.keys(L4.state), 'destructive'].join('|')})`;
    expect(found(new RegExp(`(?<![\\w-])(?:text|bg)-${states}(?:-bg)?/\\d+`, 'g'))).toEqual([]);
  });

  it('has no focus of its own, and takes the common one away only to draw it bigger', () => {
    expect(found(/focus[a-z-]*:(?:after:)?ring-[^\s'"]*/g)).toEqual([]);
    const without = classes.filter(({ name }) => /^outline-(none|hidden|0)$/.test(bare(name)));
    expect(without.filter(({ line }) => !line.includes('focus-visible:after:outline-2')).map(({ file, name }) => `${file}: ${name}`)).toEqual([]);
  });

  /* Only what is written together. A gray box with muted text inside is for a check on the painted page. */
  it('has no muted text on gray', () => {
    const isGray = (line: string) => /(?<![\w:-])bg-(muted|secondary|accent|held-bg)(?![\w/-])/.test(line);
    const muted = classes.filter(({ name, line }) => bare(name) === 'text-muted-foreground' && isGray(line));
    expect(muted.map(({ file, name }) => `${file}: ${name}`)).toEqual([]);
  });
});

/* tailwind-merge takes an unknown `text-…` for a color, and would drop the size before a real one. */
describe('cn knows the scale', () => {
  it.each(Object.keys(L4.typography.scale).map(kebab))('keeps the size «%s» and a color together', (name) => {
    expect(cn(`text-${name}`, 'text-primary')).toBe(`text-${name} text-primary`);
  });

  it('lets the last size win', () => {
    expect(cn('text-caption', 'text-body-strong')).toBe('text-body-strong');
  });

  it.each(['card', 'hover'])('lets the last shadow win: «%s»', (name) => {
    expect(cn('shadow-decision', `shadow-${name}`)).toBe(`shadow-${name}`);
  });
});
