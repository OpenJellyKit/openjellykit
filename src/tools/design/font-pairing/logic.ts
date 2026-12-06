import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Inputs } from './options';
import { s } from './strings';

export type FontClass = 'serif' | 'sans' | 'mono' | 'unknown';

/**
 * Font stacks built from fonts that ship with common operating systems, so
 * nothing is downloaded. Each ends in a generic family the browser always has.
 */
export const STACKS = {
  system: { css: code`system-ui, sans-serif`, kind: 'sans' },
  helvetica: { css: code`"Helvetica Neue", Helvetica, Arial, sans-serif`, kind: 'sans' },
  verdana: { css: code`Verdana, Geneva, sans-serif`, kind: 'sans' },
  trebuchet: { css: code`"Trebuchet MS", sans-serif`, kind: 'sans' },
  gill: { css: code`"Gill Sans", "Gill Sans MT", Calibri, sans-serif`, kind: 'sans' },
  rounded: { css: code`ui-rounded, system-ui, sans-serif`, kind: 'sans' },
  georgia: { css: code`Georgia, serif`, kind: 'serif' },
  times: { css: code`"Times New Roman", Times, serif`, kind: 'serif' },
  palatino: { css: code`Palatino, "Palatino Linotype", "Book Antiqua", serif`, kind: 'serif' },
  baskerville: { css: code`Baskerville, "Baskerville Old Face", serif`, kind: 'serif' },
  uiSerif: { css: code`ui-serif, Georgia, serif`, kind: 'serif' },
  mono: { css: code`ui-monospace, Menlo, Consolas, monospace`, kind: 'mono' },
} as const satisfies Record<string, { css: string; kind: FontClass }>;

export type StackKey = keyof typeof STACKS;

const GENERIC = new Map<string, FontClass>([
  ['serif', 'serif'],
  ['sans-serif', 'sans'],
  ['monospace', 'mono'],
  ['cursive', 'unknown'],
  ['fantasy', 'unknown'],
  ['system-ui', 'sans'],
  ['ui-serif', 'serif'],
  ['ui-sans-serif', 'sans'],
  ['ui-monospace', 'mono'],
  ['ui-rounded', 'sans'],
  ['math', 'unknown'],
]);

const isGeneric = (name: string) => GENERIC.has(name.toLowerCase());

/** A family name: letters and digits of any script, spaces, hyphens, underscores and dots. */
const FAMILY_NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u;
const MAX_FAMILIES = 12;

export type ParsedStack = {
  /** The stack as CSS, with every non-generic name quoted. */
  css: string;
  /** Every family in order, without quotes. */
  families: string[];
  kind: FontClass;
};

/**
 * Reads a font-family list someone typed. Names may be quoted or not; anything
 * that could break out of the declaration is refused. A generic family is
 * added at the end when the list has none, so the text always renders.
 */
export function parseFontList(text: string, fallback = 'sans-serif'): ParsedStack {
  const parts = text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) throw new ToolError(s.emptyFont);
  if (parts.length > MAX_FAMILIES) throw new ToolError(s.tooManyFonts(MAX_FAMILIES));
  const families = parts.map((part) => {
    const quoted = /^(["'])(.*)\1$/.exec(part);
    const name = (quoted ? quoted[2]! : part).trim().replace(/\s+/g, ' ');
    if (!FAMILY_NAME.test(name) || name.length > 100) throw new ToolError(s.badFontName(part));
    return name;
  });
  const generic = families.find((name) => isGeneric(name));
  if (!generic) families.push(fallback);
  const css = families
    .map((name) => (isGeneric(name) ? name.toLowerCase() : `"${name}"`))
    .join(', ');
  return {
    css,
    families: families.map((name) => (isGeneric(name) ? name.toLowerCase() : name)),
    // The added fallback says what renders when the fonts are missing, not what they are.
    kind: generic === undefined ? 'unknown' : (GENERIC.get(generic.toLowerCase()) ?? 'unknown'),
  };
}

export function familiesOf(css: string): string[] {
  return css.split(',').map((part) => part.trim().replace(/^"(.*)"$/, '$1'));
}

export function resolveStack(key: StackKey | 'custom', custom: string): ParsedStack {
  if (key === 'custom') return parseFontList(custom);
  const stack = STACKS[key];
  return { css: stack.css, families: familiesOf(stack.css), kind: stack.kind };
}

export type Pairing = {
  heading: ParsedStack;
  body: ParsedStack;
  /** A sentence on how the two work together. */
  advice: string;
  css: string;
};

function advise(heading: ParsedStack, body: ParsedStack): string {
  if (heading.css === body.css) return s.adviceSame;
  if (body.kind === 'mono') return s.adviceMonoBody;
  if (heading.kind === 'mono') return s.adviceMonoHeading;
  if (heading.kind === 'unknown' || body.kind === 'unknown') return s.adviceUnknown;
  if (heading.kind !== body.kind) return s.adviceContrast;
  return s.adviceSimilar;
}

export function buildPairing(inputs: Inputs): Pairing {
  const heading = resolveStack(inputs.heading, inputs.headingCustom);
  const body = resolveStack(inputs.body, inputs.bodyCustom);
  const css = [
    ':root {',
    code`  --font-heading: ${heading.css};`,
    code`  --font-body: ${body.css};`,
    '}',
    '',
    'body {',
    '  font-family: var(--font-body);',
    '  line-height: 1.6;',
    '}',
    '',
    'h1, h2, h3, h4 {',
    '  font-family: var(--font-heading);',
    code`  font-weight: ${inputs.weight};`,
    '  line-height: 1.2;',
    '}',
  ].join('\n');
  return { heading, body, advice: advise(heading, body), css };
}
