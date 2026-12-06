/**
 * XML parts as small element trees. The parser keeps document order (shapes
 * and runs interleave, and their order is what is drawn) and expands no
 * entities: a part that declares a DOCTYPE or an ENTITY is refused before it
 * is parsed, and only the five predefined entities and character references
 * are decoded here, by hand.
 */
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type El = {
  readonly name: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly children: El[];
  /** The element's own text, its text children joined. */
  text: string;
};

/** Nesting deeper than this is no presentation PowerPoint writes. */
export const MAX_XML_DEPTH = 256;

const NAMED: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/** Decodes the predefined entities and numeric character references; nothing else. */
export function decodeEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&(#[xX][0-9a-fA-F]{1,8}|#[0-9]{1,10}|amp|lt|gt|quot|apos);/g, (all, ref) => {
    const name = String(ref);
    if (name.startsWith('#')) {
      const point =
        name[1] === 'x' || name[1] === 'X'
          ? parseInt(name.slice(2), 16)
          : parseInt(name.slice(1), 10);
      if (
        !Number.isFinite(point) ||
        point < 1 ||
        point > 0x10ffff ||
        (point >= 0xd800 && point <= 0xdfff)
      ) {
        return '�';
      }
      return String.fromCodePoint(point);
    }
    return NAMED[name] ?? all;
  });
}

type OrderedNode = Record<string, unknown>;

type Parser = { parse(xml: string): unknown };

let parserPromise: Promise<Parser> | null = null;

async function loadParser(): Promise<Parser> {
  const { XMLParser } = await import('fast-xml-parser');
  return new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: '',
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: false,
    processEntities: false,
    htmlEntities: false,
    ignoreDeclaration: true,
    ignorePiTags: true,
    allowBooleanAttributes: true,
  });
}

/** Text of a part: UTF-8, or UTF-16 when it starts with a byte order mark. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  return new TextDecoder('utf-8').decode(bytes);
}

const DECLARATIONS = /<!(?:DOCTYPE|ENTITY)/i;

/** Turns the parser's ordered output into elements, without recursion. */
function toElements(nodes: unknown, part: string): El[] {
  const root: El = { name: '', attrs: {}, children: [], text: '' };
  const stack: { nodes: unknown[]; parent: El; depth: number }[] = [];
  if (Array.isArray(nodes)) stack.push({ nodes, parent: root, depth: 0 });
  while (stack.length > 0) {
    const frame = stack.pop() as { nodes: unknown[]; parent: El; depth: number };
    if (frame.depth > MAX_XML_DEPTH) throw new ToolError(s.xmlTooDeep(part));
    for (const node of frame.nodes) {
      if (!node || typeof node !== 'object') continue;
      const record = node as OrderedNode;
      for (const key of Object.keys(record)) {
        if (key === ':@') continue;
        const value = record[key];
        if (key === '#text') {
          frame.parent.text += decodeEntities(String(value ?? ''));
          continue;
        }
        const attrs: Record<string, string> = Object.create(null) as Record<string, string>;
        const rawAttrs = record[':@'];
        if (rawAttrs && typeof rawAttrs === 'object') {
          for (const [name, attr] of Object.entries(rawAttrs as Record<string, unknown>)) {
            attrs[name] = decodeEntities(String(attr ?? ''));
          }
        }
        const element: El = { name: key, attrs, children: [], text: '' };
        frame.parent.children.push(element);
        if (Array.isArray(value) && value.length > 0) {
          stack.push({ nodes: value, parent: element, depth: frame.depth + 1 });
        }
      }
    }
  }
  return root.children;
}

/**
 * Parses one part. Children are filled in document order: the stack above
 * visits siblings before their children, and each element's children list is
 * built from its own node array, so order within a parent is kept.
 */
export async function parseXml(bytes: Uint8Array, part: string): Promise<El> {
  parserPromise ??= loadParser();
  const parser = await parserPromise;
  return parseWith(parser, bytes, part);
}

export function parseWith(parser: Parser, bytes: Uint8Array, part: string): El {
  const text = decodeText(bytes);
  if (DECLARATIONS.test(text)) throw new ToolError(s.xmlEntities);
  let parsed: unknown;
  try {
    parsed = parser.parse(text);
  } catch (cause) {
    throw new ToolError(s.damagedPart(part), { cause });
  }
  const root = toElements(parsed, part).find((element) => !element.name.startsWith('?'));
  if (!root) throw new ToolError(s.damagedPart(part));
  return root;
}

export async function xmlParser(): Promise<Parser> {
  parserPromise ??= loadParser();
  return parserPromise;
}

/* Small helpers for walking elements. Names are qualified (`p:sp`, `a:t`). */

export function child(element: El | undefined, name: string): El | undefined {
  if (!element) return undefined;
  for (const item of element.children) if (item.name === name) return item;
  return undefined;
}

export function children(element: El | undefined, name: string): El[] {
  if (!element) return [];
  return element.children.filter((item) => item.name === name);
}

/** Follows a path of child names: `path(sp, 'p:nvSpPr', 'p:nvPr', 'p:ph')`. */
export function path(element: El | undefined, ...names: string[]): El | undefined {
  let current = element;
  for (const name of names) current = child(current, name);
  return current;
}

export function attr(element: El | undefined, name: string): string | undefined {
  if (!element) return undefined;
  return Object.prototype.hasOwnProperty.call(element.attrs, name)
    ? element.attrs[name]
    : undefined;
}

/** An integer attribute, or undefined when missing or not a number. */
export function intAttr(element: El | undefined, name: string): number | undefined {
  const value = attr(element, name);
  if (value === undefined || !/^\s*-?\d+\s*$/.test(value)) return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : undefined;
}

export function boolAttr(element: El | undefined, name: string): boolean | undefined {
  const value = attr(element, name);
  if (value === undefined) return undefined;
  return value === '1' || value === 'true' || value === 'on';
}

/** Depth-first search for any descendant with one of the names. */
export function hasDescendant(element: El | undefined, names: ReadonlySet<string>): boolean {
  if (!element) return false;
  const stack = [...element.children];
  while (stack.length > 0) {
    const item = stack.pop() as El;
    if (names.has(item.name)) return true;
    stack.push(...item.children);
  }
  return false;
}
