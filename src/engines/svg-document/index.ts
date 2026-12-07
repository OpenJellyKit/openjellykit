import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** One attribute of the root tag, with where its source text sits in the document. */
export type RootAttribute = { name: string; value: string; start: number; end: number };

/** The opening tag of a document's first element. `end` is the index just past its `>`. */
export type RootTag = {
  name: string;
  attributes: RootAttribute[];
  start: number;
  end: number;
  selfClosing: boolean;
};

export type ViewBox = { minX: number; minY: number; width: number; height: number };

/**
 * Where an intrinsic size came from: both `width` and `height`, one of them
 * completed from the viewBox's proportions, the viewBox alone, or neither (the
 * 300 × 150 that browsers give replaced content with no size of its own).
 */
export type SizeSource = 'attributes' | 'mixed' | 'viewBox' | 'default';

export type IntrinsicSize = { width: number; height: number; source: SizeSource };

export const DEFAULT_WIDTH = 300;
export const DEFAULT_HEIGHT = 150;

export const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

const NAME_START = /[A-Za-z_:]/;
const NAME_CHAR = /[\w.:-]/;
const SPACE = /\s/;

/** CSS absolute units and the font-relative ones at the browser's default 16 px font. */
const PX_PER_UNIT: Record<string, number> = {
  '': 1,
  px: 1,
  pt: 96 / 72,
  pc: 16,
  in: 96,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  q: 96 / 101.6,
  em: 16,
  rem: 16,
  ex: 8,
};

const LENGTH = /^([+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*([a-z]*)$/i;

/** Decodes the five predefined XML entities and character references; leaves others as written. */
export function decodeXmlEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (whole, body: string) => {
    const lower = body.toLowerCase();
    if (lower === 'amp') return '&';
    if (lower === 'lt') return '<';
    if (lower === 'gt') return '>';
    if (lower === 'quot') return '"';
    if (lower === 'apos') return "'";
    const code = lower.startsWith('#x')
      ? parseInt(lower.slice(2), 16)
      : parseInt(lower.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

function skipPast(text: string, from: number, terminator: string): number {
  const at = text.indexOf(terminator, from);
  if (at === -1) throw new ToolError(s.unclosedProlog);
  return at + terminator.length;
}

/** Skips a doctype, including an internal subset in brackets and quoted literals. */
function skipDoctype(text: string, from: number): number {
  let depth = 0;
  let quote = '';
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '[') depth++;
    else if (c === ']') depth = Math.max(0, depth - 1);
    else if (c === '>' && depth === 0) return i + 1;
  }
  throw new ToolError(s.unclosedProlog);
}

/**
 * Finds the first element of an XML document and reads its opening tag,
 * without parsing the rest. Throws a ToolError when the text has no element,
 * has text before it, or the tag is cut short.
 */
export function readRootTag(text: string): RootTag {
  if (text.trim() === '') throw new ToolError(s.empty);
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  for (;;) {
    while (i < text.length && SPACE.test(text[i] ?? '')) i++;
    if (i >= text.length) throw new ToolError(s.noRoot, { detail: s.noRootDetail });
    if (text[i] !== '<') throw new ToolError(s.textBeforeRoot);
    if (text.startsWith('<?', i)) i = skipPast(text, i + 2, '?>');
    else if (text.startsWith('<!--', i)) i = skipPast(text, i + 4, '-->');
    else if (text.slice(i, i + 9).toUpperCase() === '<!DOCTYPE') i = skipDoctype(text, i + 9);
    else if (NAME_START.test(text[i + 1] ?? '')) break;
    else throw new ToolError(s.noRoot, { detail: s.noRootDetail });
  }
  return readStartTag(text, i);
}

function readStartTag(text: string, start: number): RootTag {
  let i = start + 1;
  while (i < text.length && NAME_CHAR.test(text[i] ?? '')) i++;
  const name = text.slice(start + 1, i);
  const attributes: RootAttribute[] = [];
  for (;;) {
    while (i < text.length && SPACE.test(text[i] ?? '')) i++;
    if (i >= text.length) throw new ToolError(s.unclosedTag);
    if (text[i] === '>') return { name, attributes, start, end: i + 1, selfClosing: false };
    if (text.startsWith('/>', i)) return { name, attributes, start, end: i + 2, selfClosing: true };
    const attrStart = i;
    while (i < text.length && !/[\s=/>]/.test(text[i] ?? '')) i++;
    const attrName = text.slice(attrStart, i);
    if (attrName === '') {
      // A stray "/" not followed by ">": step over it rather than loop forever.
      i++;
      continue;
    }
    let j = i;
    while (j < text.length && SPACE.test(text[j] ?? '')) j++;
    let value = '';
    if (text[j] === '=') {
      j++;
      while (j < text.length && SPACE.test(text[j] ?? '')) j++;
      const quote = text[j];
      if (quote === '"' || quote === "'") {
        const close = text.indexOf(quote, j + 1);
        if (close === -1) throw new ToolError(s.unclosedTag);
        value = text.slice(j + 1, close);
        i = close + 1;
      } else {
        const valueStart = j;
        while (j < text.length && !/[\s>]/.test(text[j] ?? '')) j++;
        value = text.slice(valueStart, j);
        i = j;
      }
    }
    if (!attributes.some((a) => a.name === attrName)) {
      attributes.push({
        name: attrName,
        value: decodeXmlEntities(value),
        start: attrStart,
        end: i,
      });
    }
  }
}

/** True for `<svg>` and for a prefixed SVG root such as `<svg:svg>`. */
export function isSvgRoot(root: RootTag): boolean {
  return root.name === 'svg' || root.name.endsWith(':svg');
}

export function attributeOf(root: RootTag, name: string): string | undefined {
  return root.attributes.find((a) => a.name === name)?.value;
}

/**
 * A length in CSS pixels, or null when it has no fixed size: a percentage,
 * `auto`, an unknown unit, zero, a negative or something unreadable.
 */
export function parseLength(value: string | undefined): number | null {
  if (value === undefined) return null;
  const match = LENGTH.exec(value.trim());
  if (!match) return null;
  const unit = (match[2] ?? '').toLowerCase();
  const factor = PX_PER_UNIT[unit];
  if (factor === undefined) return null;
  const px = Number(match[1]) * factor;
  return Number.isFinite(px) && px > 0 ? px : null;
}

/** Four numbers separated by spaces and/or commas, with a positive width and height. */
export function parseViewBox(value: string | undefined): ViewBox | null {
  if (value === undefined) return null;
  const parts = value.trim().split(/[\s,]+/);
  if (parts.length !== 4) return null;
  const numbers = parts.map((part) =>
    /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(part) ? Number(part) : NaN,
  );
  if (!numbers.every(Number.isFinite)) return null;
  const [minX = 0, minY = 0, width = 0, height = 0] = numbers;
  if (width <= 0 || height <= 0) return null;
  return { minX, minY, width, height };
}

/** The size an SVG renders at when nothing else sizes it, in CSS pixels. */
export function intrinsicSize(root: RootTag): IntrinsicSize {
  const width = parseLength(attributeOf(root, 'width'));
  const height = parseLength(attributeOf(root, 'height'));
  const box = parseViewBox(attributeOf(root, 'viewBox'));
  if (width !== null && height !== null) return { width, height, source: 'attributes' };
  if (box) {
    const ratio = box.width / box.height;
    if (width !== null) return { width, height: width / ratio, source: 'mixed' };
    if (height !== null) return { width: height * ratio, height, source: 'mixed' };
    return { width: box.width, height: box.height, source: 'viewBox' };
  }
  return {
    width: width ?? DEFAULT_WIDTH,
    height: height ?? DEFAULT_HEIGHT,
    source: width === null && height === null ? 'default' : 'mixed',
  };
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/**
 * Rewrites the root tag: a string sets an attribute (replacing it where it
 * stands, or appending it), null removes it. The rest of the document is
 * returned byte for byte.
 */
export function setRootAttributes(
  text: string,
  root: RootTag,
  changes: Readonly<Record<string, string | null>>,
): string {
  const pending = new Map(Object.entries(changes));
  const parts: string[] = [`<${root.name}`];
  for (const attribute of root.attributes) {
    if (!pending.has(attribute.name)) {
      parts.push(` ${text.slice(attribute.start, attribute.end)}`);
      continue;
    }
    const next = pending.get(attribute.name);
    pending.delete(attribute.name);
    if (next !== null && next !== undefined) {
      parts.push(` ${attribute.name}="${escapeAttribute(next)}"`);
    }
  }
  for (const [name, value] of pending) {
    if (value !== null) parts.push(` ${name}="${escapeAttribute(value)}"`);
  }
  parts.push(root.selfClosing ? '/>' : '>');
  return text.slice(0, root.start) + parts.join('') + text.slice(root.end);
}

/** The namespace an unprefixed `<svg>` needs to be drawn as an image. */
export function needsNamespace(root: RootTag): boolean {
  return root.name === 'svg' && attributeOf(root, 'xmlns') === undefined;
}
