import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { compile } from 'tailwindcss';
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

/* Tailwind itself, with our stylesheet: the only one that knows which classes paint something. */
const SHEETS: Record<string, string> = {
  tailwindcss: 'tailwindcss/index.css',
  'tw-animate-css': 'tw-animate-css/dist/tw-animate.css',
  'shadcn/tailwind.css': 'shadcn/dist/tailwind.css',
};
/* Where they are installed: in a worktree, it can be a folder further up. */
const MODULES = path.resolve(createRequire(__filename).resolve('tailwindcss/package.json'), '../..');
const tailwind = await compile(readFileSync(path.join(ROOT, 'src/app/globals.css'), 'utf8'), {
  loadStylesheet: async (id, base) => ({
    path: id,
    base,
    content: readFileSync(path.join(MODULES, SHEETS[id]), 'utf8'),
  }),
});
const known = new Map<string, boolean>();
/** Whether a class paints something: asking for it makes the stylesheet grow. */
function exists(name: string) {
  if (!known.has(name)) known.set(name, tailwind.build([]) !== tailwind.build([name]));
  return known.get(name) === true;
}

/** What a property is declared as, the nth time. The desktop scale is the second time of each size. */
const declared = (name: string, nth = 0) =>
  [...CSS.matchAll(new RegExp(`(?<![\\w-])${name}:\\s*([^;}]+)`, 'g'))][nth]?.[1].trim();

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
  const value = new RegExp(`(?<![\\w-])${name}:\\s*([^;}]+)`).exec(body)?.[1].trim();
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

describe('the stylesheet says nothing else', () => {
  const scale = Object.keys(L4.typography.scale).map((name) => `--text-${kebab(name)}`);
  const declarations = [...CSS.matchAll(/(?<![\w-])([\w-]+):\s*([^;{}]+)(?=[;}])/g)].map(([, name, value]) => ({ name, value: value.trim() }));

  /** The names of a family, without the lines and weights that go with each size. */
  const namesOf = (family: string) =>
    [...new Set([...CSS.matchAll(new RegExp(`(?<![\\w-])--${family}-([\\w-]+?)(?:--[\\w-]+)?:`, 'g'))].map(([, name]) => name))].sort();

  it.each<[string, string[]]>([
    ['brand', Object.keys(L4.brand)],
    ['ink', Object.keys(L4.text).map(kebab)],
    ['surface', ['canvas', 'attraction', 'card', 'border']],
    ['state', Object.keys(L4.state).flatMap((name) => [`${name}-text`, `${name}-bg`])],
    ['gradient', ['brand', 'hero']],
  ])('has the values of L4 for «%s», and no other', (family, names) => {
    expect(namesOf(family)).toEqual([...names].sort());
  });

  /* When a new version of L4 brings one more, this is what says it. */
  it.each<[string, string[]]>([
    ['surface', ['overlay', 'skeleton', 'skeletonHighlight']],
    ['gradient', ['trust', 'textOverlay']],
    ['radius', ['pill']],
    ['shadow', ['raised']],
  ])('leaves out of the «%s» of L4 only what no screen uses yet', (family, unused) => {
    expect(Object.keys(L4[family]).filter((name) => !namesOf(family).includes(name)).sort()).toEqual([...unused].sort());
  });

  it.each<[string, string[]]>([
    ['text', scale.map((name) => name.replace('--text-', ''))],
    ['shadow', ['card', 'hover', 'decision']],
    ['radius', ['sm', 'md', 'lg', 'xl']],
    ['font-weight', ['normal', 'medium', 'semibold', 'bold']],
    ['font', ['sans', ...['normal', 'medium', 'semibold', 'bold'].map((name) => `weight-${name}`)]],
    ['drop-shadow', []],
    ['inset-shadow', []],
    ['text-shadow', []],
  ])('has the names of L4 for «%s», and not the ones of Tailwind', (family, names) => {
    expect(namesOf(family)).toEqual([...names].sort());
    expect(declared(`--${family}-\\*`)).toBe('initial');
  });

  /* The checks of this file read one declaration of each. A second one would win on the screen without being seen. */
  it('says each value once, except what changes with the zone or the screen', () => {
    const times = new Map<string, number>();
    for (const { name } of declarations) if (name.startsWith('--')) times.set(name, (times.get(name) ?? 0) + 1);
    const again = [...times].filter(([, count]) => count > 1).map(([name, count]) => `${name} ×${count}`);
    const expected = [
      ...['--background', '--muted-foreground', ...scale, ...scale.map((name) => `${name}--line-height`)].map((name) => `${name} ×2`),
      '--motion-hover ×3',
      '--motion-state ×3',
    ];
    expect(again.sort()).toEqual(expected.sort());
  });

  /* A rule here reaches every screen: the whole list, for a new one to be a decision. */
  it('paints by itself only this', () => {
    expect(declarations.filter(({ name }) => !name.startsWith('--')).map(({ name, value }) => `${name}: ${value}`)).toEqual([
      // The one of what repeats while it waits.
      `opacity: ${L4.motion.skeleton.opacityFrom}`,
      'outline: 2px solid var(--ring)',
      'outline-offset: 2px',
      'accent-color: var(--primary)',
      'scroll-padding-top: 5rem',
      'background: var(--background)',
      'color: var(--foreground)',
      'font-size: var(--text-body)',
      'line-height: var(--text-body--line-height)',
      'overflow-wrap: anywhere',
      'background: var(--state-brand-bg)',
      'color: var(--ink-primary)',
    ]);
    expect([...CSS.matchAll(/@apply\s+([^;}]+)/g)].map(([, names]) => names.trim())).toEqual(['border-border']);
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

  it.each(pairs)('%s on %s reaches the contrast of a text', (text, surface) => {
    expect(contrast(resolved(text), resolved(surface))).toBeGreaterThanOrEqual(L4.accessibility.minContrastBody);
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

  it('the attraction zone is the home, with its own background, and the rest is the canvas', () => {
    expect(readFileSync(path.join(ROOT, 'src/app/page.tsx'), 'utf8')).toContain('data-zone="attraction"');
    expect(within(attraction, '--background')?.toLowerCase()).toBe(L4.surface.attraction.toLowerCase());
    expect(resolved('--background').toLowerCase()).toBe(L4.surface.canvas.toLowerCase());
  });

  it('muted text can be read there: it takes the secondary color', () => {
    expect(contrast(L4.text.muted, L4.surface.attraction)).toBeLessThan(4.5);
    expect(within(attraction, '--muted-foreground')?.toLowerCase()).toBe(L4.text.secondary.toLowerCase());
  });

  it('each one moves at its own pace, and nothing moves for who asks for less', () => {
    const less = rule(/prefers-reduced-motion: reduce\)\s*\{\s*:root,\s*\[data-zone='attraction'\]/);
    for (const change of ['hover', 'state']) {
      expect(within(rule(/:root/), `--motion-${change}`)).toBe(`${L4.motion.calm[change]}ms`);
      expect(within(attraction, `--motion-${change}`)).toBe(`${L4.motion.attraction[change]}ms`);
      expect(within(less, `--motion-${change}`)).toBe('0ms');
    }
    expect(declared('--default-transition-duration')).toBe('var(--motion-hover)');
    expect(plain(declared('--default-transition-timing-function') ?? '')).toBe(plain(L4.motion.easing.standard));
    expect(plain(declared('--ease-enter') ?? '')).toBe(plain(L4.motion.easing.enter));
  });

  it('only what waits for an answer repeats, at the pace of L4', () => {
    const { durationMs } = L4.motion.skeleton;
    expect([...CSS.matchAll(/--animate-([\w-]+):\s*([^;]+)/g)].map(([, name, value]) => [name, value])).toEqual([
      ['waiting', `waiting ${durationMs}ms ease-in-out infinite`],
    ]);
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

describe('the sticky header', () => {
  it('leaves room for what is reached under it, only where there is one', () => {
    expect(readFileSync(path.join(ROOT, 'src/components/site-header.tsx'), 'utf8')).toMatch(/<header data-sticky-header className="sticky /);
    expect(within(rule(/html:has\(\[data-sticky-header\]\)/), 'scroll-padding-top')).toBe('5rem');
  });
});

describe('type, shape and depth', () => {
  const scale = Object.entries<{ mobile: number[]; desktop: number[]; weight: number }>(L4.typography.scale);

  it('the typeface is the one of L4, served by the application', () => {
    expect(declared('--font-sans')).toBe(L4.typography.family.replace('Manrope', 'var(--font-manrope)'));
    const layout = readFileSync(path.join(ROOT, 'src/app/layout.tsx'), 'utf8');
    expect(layout).toMatch(/localFont\(\{\s*src: '[^']*\/manrope-[^']*',\s*variable: '--font-manrope'/);
  });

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
  const files = ['src/app', 'src/components', 'src/lib'].flatMap((folder) =>
    readdirSync(path.join(ROOT, folder), { recursive: true, encoding: 'utf8' })
      .filter((name) => /\.tsx?$/.test(name))
      .map((name) => path.join(folder, name)),
  );
  const LOGO = 'src/components/libox-logo.tsx';
  /** Every match, with its file, for the failure to say where to look. */
  const found = (pattern: RegExp, except: string[] = []) =>
    files
      .filter((file) => !except.includes(file))
      .flatMap((file) => [...readFileSync(path.join(ROOT, file), 'utf8').matchAll(pattern)].map(([text]) => `${file}: ${text}`));

  /* What may be a class: every word, without the comments and without the attributes that carry something else. */
  const classes = files.flatMap((file) =>
    readFileSync(path.join(ROOT, file), 'utf8')
      .replace(/(?<![\w-])(?!\w*class(?:Name)?=)[\w-]+="[^"]*"/gi, '')
      .replace(/(?<!\w)\/\*[\s\S]*?\*\/|(?<=\s)\/\/.*$/gm, '')
      .split('\n')
      .flatMap((line) => line.split(/[\s'"`]+/).map((name) => ({ file, line, name }))),
  );
  type Class = (typeof classes)[number];
  const report = (some: Class[]) => some.map(({ file, name }) => `${file}: ${name}`);

  /** A class without its variants, its sign and its opacity. */
  const bare = (name: string) =>
    name.replace(/^(?:(?:\[[^\]]*\]|[^:[\]])+:)+/, '').replace(/^[!-]|!$/g, '').replace(/\/(?:\d+|\[[^\]]*\])$/, '');

  /* The ones that carry a color, a size, a weight, a radius or a shadow. The last ones, also with no name behind. */
  const painted =
    /^(?:text|bg|border|divide|fill|stroke|from|via|to|ring|inset-ring|outline|accent|caret|decoration|placeholder|font)-|^(?:rounded|(?:drop-|inset-|text-)?shadow)(?:-|$)/;

  /** Whether it paints something, which only Tailwind knows, and with a value of the stylesheet. */
  const isOurs = (name: string) => {
    // Only for the fingers: below 16px, iOS zooms the page when a field takes the focus.
    if (name === 'pointer-coarse:text-[1rem]') return true;
    const property = /^\[([\w-]+):.+\]$/.exec(bare(name))?.[1];
    if (property) return property.startsWith('--') && declared(property) === undefined;
    return !painted.test(bare(name)) || (!/[[(]/.test(bare(name)) && exists(name));
  };

  it('looks at every screen', () => {
    expect(files.length).toBeGreaterThan(30);
    expect(classes.filter(({ name }) => painted.test(bare(name))).length).toBeGreaterThan(200);
  });

  it.each([
    'text-body hover:text-primary/80 bg-primary/[0.08] font-medium border-t border-t-transparent border-l-primary',
    'rounded-tl-lg rounded-t-none ring-inset bg-no-repeat bg-clip-text decoration-wavy -outline-offset-2 text-center',
  ])('takes for ours: %s', (names) => {
    expect(names.split(' ').filter((name) => !isOurs(name))).toEqual([]);
  });

  it.each([
    'text-sm text-gray-400 hover:bg-red-500/20 text-[13px] bg-[rgb(255,0,0)] text-(--brand-green) font-extrabold font-[800]',
    'font-mono rounded hover:shadow drop-shadow shadow-2xl shadow-lg drop-shadow-2xl inset-shadow-sm text-shadow-lg rounded-3xl rounded-card',
    '[color:red] hover:[outline:none] [--primary:red]',
  ])('does not take for ours: %s', (names) => {
    expect(names.split(' ').filter(isOurs)).toEqual([]);
  });

  it('has no color, size, weight, radius or shadow outside the stylesheet', () => {
    expect(report(classes.filter(({ name }) => !isOurs(name)))).toEqual([]);
  });

  it('has no color written by hand, except in the logo', () => {
    const byHand = /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b(?=['";])|(?<![\w-])(?:rgba?|hsla?|hwb|oklch|oklab|lch|lab|color)\(/gi;
    expect(found(byHand, [LOGO])).toEqual([]);
    expect(found(/(?<![\w-])(?:fill|stroke|color|stopColor)=\{?["'`](?!none\b|currentColor\b)[^"'`]*/g, [LOGO])).toEqual([]);
  });

  it('has no inline style, except the advance of a bar and the art of a prize', () => {
    expect(found(/(?<![\w-])style\s*=\s*\{(?!\{ transform: `scaleX\([^`]*` \}\}|\{ background: art\.ramp \}\}).*/g)).toEqual([]);
  });

  it('repeats no movement for who asks for less', () => {
    expect(found(/(?<!motion-safe:)(?<![\w-])animate-(?:waiting|pulse|spin|ping|bounce)/g)).toEqual([]);
  });

  it('has one width for every page, the one of L4', () => {
    const { xl } = L4.breakpoints;
    const margins = 2 * 32;
    expect(px(declared('--container-page'))).toBe(1200 + margins);
    expect(px(declared('--container-page'))).toBeLessThanOrEqual(xl);
    expect(found(/max-w-(?:5xl|6xl|7xl)|max-w-page/g)).toEqual(['src/lib/utils.ts: max-w-page']);
  });

  it('does not thin a state color, which was measured as it is', () => {
    const states = `(?:${[...Object.keys(L4.state), 'destructive'].join('|')})`;
    expect(found(new RegExp(`(?<![\\w-])(?:text|bg)-${states}(?:-bg)?/[\\d[(]+`, 'g'))).toEqual([]);
  });

  it('has no focus of its own, and takes the common one away only to draw it bigger', () => {
    // With its opacity, that `bare` takes away: a ring that cannot be seen is no ring.
    const outline = ({ name, line }: Class) => /(?:^|:)!?-?outline(-.+)?$/.exec(name) && !(name === 'outline' && /variant/.test(line));
    const isCommon = ({ name, line }: Class) =>
      /(?:^|:)-?outline-(?:2|offset-2|ring)$/.test(name) ||
      (name === 'focus-visible:outline-none' && line.includes('focus-visible:after:outline-2'));
    expect(report(classes.filter((one) => outline(one) && !isCommon(one)))).toEqual([]);
    expect(found(/focus[a-z-]*:(?:after:)?ring-[^\s'"]*/g)).toEqual([]);
  });

  /* Only what is written together. A gray box with muted text inside is for a check on the painted page. */
  it('has no muted text on gray', () => {
    const isGray = (line: string) => /(?<![\w:-])bg-(muted|secondary|accent|held-bg)(?![\w/-])/.test(line);
    expect(report(classes.filter(({ name, line }) => bare(name) === 'text-muted-foreground' && isGray(line)))).toEqual([]);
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
