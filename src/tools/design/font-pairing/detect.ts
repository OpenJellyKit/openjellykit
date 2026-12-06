import { code } from '@/lib/strings';

/** Wide and narrow letters and digits, so that almost any two fonts measure differently. */
const PROBE = code`mmmmmmmmmmlli WW 0123456789 @#&`;
const BASES = ['monospace', 'serif', 'sans-serif'] as const;
const PURE_GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'math']);
const KEYWORDS = new Set(['system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded']);

let context: CanvasRenderingContext2D | null | undefined;

function measure(font: string): number {
  context!.font = font;
  return context!.measureText(PROBE).width;
}

/**
 * Whether the browser has a font for `family`, by measuring text in it with
 * each generic family as the fallback: if every measurement equals the
 * fallback alone, the family was not found. Works the same in every engine,
 * and for keywords such as ui-rounded that only some browsers know.
 */
function available(family: string): boolean {
  const name = KEYWORDS.has(family) ? family : code`"${family}"`;
  return BASES.some((base) => measure(code`72px ${name}, ${base}`) !== measure(code`72px ${base}`));
}

export type Resolved =
  { kind: 'font'; family: string } | { kind: 'generic'; family: string } | { kind: 'unknown' };

/** The family the browser will actually draw a stack with. */
export function resolveRendered(families: readonly string[]): Resolved {
  if (context === undefined) context = document.createElement('canvas').getContext('2d');
  if (!context) return { kind: 'unknown' };
  for (const family of families) {
    if (PURE_GENERIC.has(family)) return { kind: 'generic', family };
    if (available(family)) return { kind: 'font', family };
  }
  return { kind: 'unknown' };
}
