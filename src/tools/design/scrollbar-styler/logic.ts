import { contrastRatio, parseHexColor } from '@/engines/css-color';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** The class the live preview styles; the person's own selector is never put in the page. */
export const PREVIEW_CLASS = 'scrollbar-styler-preview';

const MAX_SELECTOR = 200;

/**
 * Splits a selector list at its top-level commas, so `a, :is(b, c)` gives
 * `a` and `:is(b, c)`. Refuses anything that could end the rule early or
 * start another one, since the selector is pasted into a stylesheet.
 */
export function selectorParts(input: string): string[] {
  const text = input.trim();
  if (!text) throw new ToolError(s.emptySelector);
  if (text.length > MAX_SELECTOR) throw new ToolError(s.longSelector(MAX_SELECTOR));
  if (/[{};<@\\]|\/\*|\*\//.test(text)) throw new ToolError(s.badSelector);
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') {
      depth -= 1;
      if (depth < 0) throw new ToolError(s.badSelector);
    } else if (ch === ',' && depth === 0) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  if (quote || depth !== 0) throw new ToolError(s.badSelector);
  parts.push(text.slice(start).trim());
  if (parts.some((part) => !part)) throw new ToolError(s.badSelector);
  return parts;
}

const withPseudo = (parts: string[], pseudo: string) =>
  parts.map((part) => `${part}${pseudo}`).join(',\n');

/** The CSS for the chosen selector: standard properties plus WebKit pseudo-elements. */
export function buildCss(options: Options, selector: string = options.selector): string {
  const parts = selectorParts(selector);
  const list = parts.join(',\n');
  const thin = options.width === 'thin' ? code`  scrollbar-width: thin;\n` : '';
  const standardBody = code`${thin}  scrollbar-color: ${options.thumb} ${options.track};`;
  const block = code`${list} {\n${standardBody}\n}`;
  const indented = block
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n');
  const standard =
    options.strategy === 'split'
      ? code`@supports not selector(::-webkit-scrollbar) {\n${indented}\n}`
      : block;
  const rule = (pseudo: string, body: string) => code`${withPseudo(parts, pseudo)} {\n${body}\n}`;
  const inset = options.inset;
  const thumbBody = [
    code`  background-color: ${options.thumb};`,
    code`  border-radius: ${options.radius}px;`,
    ...(inset > 0
      ? [code`  border: ${inset}px solid transparent;`, code`  background-clip: padding-box;`]
      : []),
  ].join('\n');
  return [
    standard,
    rule('::-webkit-scrollbar', code`  width: ${options.size}px;\n  height: ${options.size}px;`),
    rule('::-webkit-scrollbar-track', code`  background: ${options.track};`),
    rule('::-webkit-scrollbar-thumb', thumbBody),
    rule('::-webkit-scrollbar-thumb:hover', code`  background-color: ${options.thumbHover};`),
    rule('::-webkit-scrollbar-corner', code`  background: ${options.track};`),
  ].join('\n\n');
}

/** The same rules aimed at the preview box only. */
export function previewCss(options: Options): string {
  return buildCss(options, `.${PREVIEW_CLASS}`);
}

/** Contrast between thumb and track; WCAG 1.4.11 asks 3 : 1 of interface parts. */
export function thumbContrast(options: Options): number {
  return contrastRatio(parseHexColor(options.thumb), parseHexColor(options.track));
}

/** Cuts a ratio to two decimals, as WCAG allows no rounding up: 2.999 shows as 2.99. */
export function formatRatio(ratio: number): string {
  return (Math.floor(ratio * 100 + 1e-9) / 100).toFixed(2);
}
