/*
 * A forgiving reader for the XML and XHTML inside an EPUB. Books in the wild are often not
 * well-formed (unclosed tags, HTML entities an XML parser rejects), and a reader that gives up on
 * the first mistake would lose the whole chapter. This one never throws: it yields tags and text
 * in order and leaves structure to the caller.
 */

export type Token =
  | { kind: 'open'; name: string; attrs: ReadonlyMap<string, string>; selfClosing: boolean }
  | { kind: 'close'; name: string }
  | { kind: 'text'; text: string };

/** Entities defined by XML, and the HTML ones that books commonly use without declaring them. */
const NAMED: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  ensp: '\u2002',
  emsp: '\u2003',
  thinsp: '\u2009',
  zwnj: '\u200c',
  zwj: '\u200d',
  shy: '\u00ad',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  sbquo: '‚',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  laquo: '«',
  raquo: '»',
  lsaquo: '‹',
  rsaquo: '›',
  bull: '•',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
  deg: '°',
  times: '×',
  divide: '÷',
  sect: '§',
  para: '¶',
  dagger: '†',
  Dagger: '‡',
  prime: '′',
  Prime: '″',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
};

const ENTITY = /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z][A-Za-z0-9]{1,31}));/g;

/** Replaces character references. Unknown names, and numbers that are not characters, stay as written. */
export function decodeEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(ENTITY, (whole, decimal?: string, hex?: string, name?: string) => {
    if (name !== undefined) return NAMED[name] ?? whole;
    const point = decimal !== undefined ? Number(decimal) : parseInt(hex ?? '', 16);
    if (point === 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return whole;
    return String.fromCodePoint(point);
  });
}

const MAX_TAG_LENGTH = 64 * 1024;

const ATTRIBUTE = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

/** The name without its namespace prefix, lowercased: `dc:title` and `TITLE` are both `title`. */
function localName(raw: string): string {
  const colon = raw.lastIndexOf(':');
  return (colon >= 0 ? raw.slice(colon + 1) : raw).toLowerCase();
}

function parseAttributes(source: string): Map<string, string> {
  const attrs = new Map<string, string>();
  for (const match of source.matchAll(ATTRIBUTE)) {
    const raw = match[1] ?? '';
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    // Prefixed names keep their prefix too, so epub:type can be told apart from type.
    const lower = raw.toLowerCase();
    if (!attrs.has(lower)) attrs.set(lower, decodeEntities(value));
    const local = localName(raw);
    if (!attrs.has(local)) attrs.set(local, decodeEntities(value));
  }
  return attrs;
}

/** Yields the tags and text of a document in order. Comments, CDATA markers and declarations are skipped. */
export function* tokens(source: string): Generator<Token> {
  let at = 0;
  const length = source.length;
  while (at < length) {
    const open = source.indexOf('<', at);
    if (open < 0) {
      yield { kind: 'text', text: decodeEntities(source.slice(at)) };
      return;
    }
    if (open > at) yield { kind: 'text', text: decodeEntities(source.slice(at, open)) };

    if (source.startsWith('<!--', open)) {
      const end = source.indexOf('-->', open + 4);
      at = end < 0 ? length : end + 3;
      continue;
    }
    if (source.startsWith('<![CDATA[', open)) {
      const end = source.indexOf(']]>', open + 9);
      const stop = end < 0 ? length : end;
      yield { kind: 'text', text: source.slice(open + 9, stop) };
      at = end < 0 ? length : end + 3;
      continue;
    }
    if (source.startsWith('<!', open) || source.startsWith('<?', open)) {
      const end = source.indexOf('>', open + 2);
      at = end < 0 ? length : end + 1;
      continue;
    }

    const end = findTagEnd(source, open + 1);
    if (end < 0) {
      // A "<" that does not start a tag is text, as a browser would show it.
      yield { kind: 'text', text: '<' };
      at = open + 1;
      continue;
    }
    const body = source.slice(open + 1, end);
    at = end + 1;
    if (body.startsWith('/')) {
      const name = /^\/\s*([^\s/>]+)/.exec(body)?.[1];
      if (name) yield { kind: 'close', name: localName(name) };
      continue;
    }
    const name = /^([A-Za-z][^\s/>]*)/.exec(body)?.[1];
    if (!name) {
      yield { kind: 'text', text: decodeEntities(`<${body}>`) };
      continue;
    }
    const selfClosing = body.endsWith('/');
    const attrSource = body.slice(name.length, selfClosing ? -1 : undefined);
    yield { kind: 'open', name: localName(name), attrs: parseAttributes(attrSource), selfClosing };
  }
}

/** The ">" that ends a tag, skipping any inside quoted attribute values. */
function findTagEnd(source: string, from: number): number {
  let quote = '';
  // No real tag is this long; the cap keeps a stray quote from making every later "<" rescan the rest.
  const stop = Math.min(source.length, from + MAX_TAG_LENGTH);
  for (let index = from; index < stop; index += 1) {
    const char = source.charAt(index);
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '>') {
      return index;
    } else if (char === '<') {
      // A new tag before this one closed: this one was broken.
      return -1;
    }
  }
  return -1;
}
