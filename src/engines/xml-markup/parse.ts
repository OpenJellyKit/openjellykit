import { code } from '@/lib/strings';

/*
 * A well-formedness checker for XML 1.0 that also builds a light tree.
 *
 * It checks what a non-validating parser must: one root element, matched and
 * properly nested tags, legal names, quoted and unique attributes, entity and
 * character references, comments, CDATA, processing instructions, the XML
 * declaration and the DOCTYPE. It does not read external DTDs or validate
 * against a schema. The scan is a single loop over the text, so nesting depth
 * cannot overflow the call stack here.
 */

export type XmlAttribute = { name: string; value: string; quote: '"' | "'" };

export type XmlElement = {
  kind: 'element';
  name: string;
  attributes: XmlAttribute[];
  children: XmlNode[];
  selfClosing: boolean;
  /** Offsets of the element's whole source, start tag to end tag. */
  start: number;
  end: number;
  /** Offsets of what lies between the start tag and the end tag. */
  contentStart: number;
  contentEnd: number;
};

export type XmlNode =
  | XmlElement
  | { kind: 'text' | 'cdata' | 'comment' | 'pi' | 'declaration' | 'doctype'; raw: string };

export type XmlProblemCode =
  | 'empty'
  | 'noRoot'
  | 'multipleRoots'
  | 'textOutsideRoot'
  | 'unclosedTag'
  | 'unfinishedTag'
  | 'mismatchedTag'
  | 'unexpectedEndTag'
  | 'badEndTag'
  | 'badName'
  | 'strayLessThan'
  | 'badMarkup'
  | 'missingSpace'
  | 'badAttribute'
  | 'attributeWithoutValue'
  | 'unquotedAttribute'
  | 'duplicateAttribute'
  | 'ltInAttribute'
  | 'badEntity'
  | 'undefinedEntity'
  | 'badCharRef'
  | 'illegalChar'
  | 'unclosedComment'
  | 'doubleHyphen'
  | 'unclosedCdata'
  | 'cdataOutsideRoot'
  | 'cdataEndInText'
  | 'unclosedPi'
  | 'misplacedDeclaration'
  | 'badDeclaration'
  | 'unclosedDoctype'
  | 'misplacedDoctype'
  | 'tooDeep';

export type XmlProblem = {
  code: XmlProblemCode;
  /** 1-based line and column (columns count characters, not UTF-16 units). */
  line: number;
  column: number;
  offset: number;
  /** The tag, attribute or entity concerned, when there is one. */
  name?: string;
  /** For a mismatched end tag: the element that was open, and its line. */
  expected?: string;
  openedLine?: number;
};

export type XmlStats = {
  root: string;
  elements: number;
  attributes: number;
  maxDepth: number;
  distinctNames: number;
  comments: number;
  cdata: number;
  processingInstructions: number;
  namespaces: number;
  doctype: boolean;
  version: string | null;
  encoding: string | null;
  /** True when a DOCTYPE may define entities this checker cannot see. */
  entitiesUnchecked: boolean;
};

export type XmlDocument = { nodes: XmlNode[]; root: XmlElement };

export type XmlParseResult =
  { ok: true; document: XmlDocument; stats: XmlStats } | { ok: false; problem: XmlProblem };

export const MAX_DEPTH = 1000;

// The NameStartChar and NameChar ranges of XML 1.0, fifth edition.
const START = code`:A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}`;
const REST = code`${START}\\-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040`;
const NAME = new RegExp(`[${START}][${REST}]*`, 'uy');
const REFERENCE = new RegExp(`&(?:#([0-9]+)|#x([0-9a-fA-F]+)|([${START}][${REST}]*));`, 'uy');
const PREDEFINED = new Set(['amp', 'lt', 'gt', 'quot', 'apos']);

class Failure {
  constructor(
    readonly code: XmlProblemCode,
    readonly offset: number,
    readonly extra: Partial<Pick<XmlProblem, 'name' | 'expected' | 'openedLine'>> = {},
  ) {}
}

function isXmlChar(cp: number): boolean {
  return (
    cp === 0x9 ||
    cp === 0xa ||
    cp === 0xd ||
    (cp >= 0x20 && cp <= 0xd7ff) ||
    (cp >= 0xe000 && cp <= 0xfffd) ||
    (cp >= 0x10000 && cp <= 0x10ffff)
  );
}

/** Line and column of an offset, counting columns in characters. */
export function positionOf(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      lineStart = i + 1;
    }
  }
  let column = 1;
  for (let i = lineStart; i < offset && i < text.length; i++) {
    const unit = text.charCodeAt(i);
    // A surrogate pair is one character.
    if (unit >= 0xd800 && unit <= 0xdbff && i + 1 < offset) i++;
    column++;
  }
  return { line, column };
}

function firstIllegalChar(text: string): number {
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        i++;
        continue;
      }
      return i;
    }
    if (!isXmlChar(unit)) return i;
  }
  return -1;
}

function isSpace(code: number): boolean {
  return code === 0x20 || code === 0x9 || code === 0xa || code === 0xd;
}

function readName(text: string, at: number): string | null {
  NAME.lastIndex = at;
  const match = NAME.exec(text);
  return match ? match[0] : null;
}

export function parseXml(input: string): XmlParseResult {
  try {
    return parse(input);
  } catch (error) {
    if (!(error instanceof Failure)) throw error;
    const { line, column } = positionOf(input, error.offset);
    return {
      ok: false,
      problem: { code: error.code, line, column, offset: error.offset, ...error.extra },
    };
  }
}

function parse(text: string): XmlParseResult {
  const length = text.length;
  if (text.trim() === '' || (text.charCodeAt(0) === 0xfeff && text.slice(1).trim() === '')) {
    throw new Failure('empty', 0);
  }
  const illegal = firstIllegalChar(text);
  if (illegal >= 0) {
    const cp = text.codePointAt(illegal) ?? 0;
    throw new Failure('illegalChar', illegal, {
      name: `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`,
    });
  }

  const begin = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const nodes: XmlNode[] = [];
  const stack: { element: XmlElement; line: number }[] = [];
  const declared = new Set<string>();
  const names = new Set<string>();
  const stats: XmlStats = {
    root: '',
    elements: 0,
    attributes: 0,
    maxDepth: 0,
    distinctNames: 0,
    comments: 0,
    cdata: 0,
    processingInstructions: 0,
    namespaces: 0,
    doctype: false,
    version: null,
    encoding: null,
    entitiesUnchecked: false,
  };
  let root: XmlElement | null = null;
  let rootClosed = false;
  let i = begin;
  let line = 1;
  let lineCountedTo = 0;

  const lineAt = (offset: number): number => {
    for (let k = lineCountedTo; k < offset; k++) if (text.charCodeAt(k) === 10) line++;
    lineCountedTo = Math.max(lineCountedTo, offset);
    return line;
  };

  const append = (node: XmlNode) => {
    const top = stack[stack.length - 1];
    if (top) top.element.children.push(node);
    else nodes.push(node);
  };

  const checkReferences = (segment: string, offset: number) => {
    let at = segment.indexOf('&');
    while (at >= 0) {
      REFERENCE.lastIndex = at;
      const match = REFERENCE.exec(segment);
      if (!match) throw new Failure('badEntity', offset + at);
      const [whole, decimal, hex, entity] = match;
      if (decimal !== undefined || hex !== undefined) {
        const cp = decimal !== undefined ? Number(decimal) : parseInt(hex ?? '', 16);
        if (!Number.isFinite(cp) || !isXmlChar(cp)) throw new Failure('badCharRef', offset + at);
      } else if (
        entity !== undefined &&
        !PREDEFINED.has(entity) &&
        !declared.has(entity) &&
        !stats.entitiesUnchecked
      ) {
        throw new Failure('undefinedEntity', offset + at, { name: entity });
      }
      at = segment.indexOf('&', at + whole.length);
    }
  };

  while (i < length) {
    if (text.charCodeAt(i) !== 60 /* < */) {
      const next = text.indexOf('<', i);
      const end = next < 0 ? length : next;
      const raw = text.slice(i, end);
      if (stack.length === 0) {
        const firstContent = raw.search(/[^ \t\r\n]/);
        if (firstContent >= 0) throw new Failure('textOutsideRoot', i + firstContent);
      } else {
        checkReferences(raw, i);
        const cdataEnd = raw.indexOf(']]>');
        if (cdataEnd >= 0) throw new Failure('cdataEndInText', i + cdataEnd);
      }
      append({ kind: 'text', raw });
      i = end;
      continue;
    }

    if (text.startsWith('<?', i)) {
      const close = text.indexOf('?>', i + 2);
      if (close < 0) throw new Failure('unclosedPi', i);
      const target = readName(text, i + 2);
      if (target === null) throw new Failure('badName', i + 2);
      const after = text.charCodeAt(i + 2 + target.length);
      if (!isSpace(after) && i + 2 + target.length !== close) throw new Failure('badName', i + 2);
      const raw = text.slice(i, close + 2);
      if (target.toLowerCase() === 'xml') {
        if (target !== 'xml' || i !== begin) throw new Failure('misplacedDeclaration', i);
        const version = /^<\?xml[ \t\r\n]+version[ \t\r\n]*=[ \t\r\n]*(["'])(1\.[0-9]+)\1/.exec(
          raw,
        );
        if (!version) throw new Failure('badDeclaration', i);
        stats.version = version[2] ?? null;
        const encoding =
          /[ \t\r\n]encoding[ \t\r\n]*=[ \t\r\n]*(["'])([A-Za-z][A-Za-z0-9._-]*)\1/.exec(raw);
        stats.encoding = encoding?.[2] ?? null;
        nodes.push({ kind: 'declaration', raw });
      } else {
        stats.processingInstructions++;
        append({ kind: 'pi', raw });
      }
      i = close + 2;
      continue;
    }

    if (text.startsWith('<!--', i)) {
      const close = text.indexOf('-->', i + 4);
      if (close < 0) throw new Failure('unclosedComment', i);
      const body = text.slice(i + 4, close);
      const hyphens = body.indexOf('--');
      if (hyphens >= 0) throw new Failure('doubleHyphen', i + 4 + hyphens);
      if (body.endsWith('-')) throw new Failure('doubleHyphen', close - 1);
      stats.comments++;
      append({ kind: 'comment', raw: text.slice(i, close + 3) });
      i = close + 3;
      continue;
    }

    if (text.startsWith('<![CDATA[', i)) {
      if (stack.length === 0) throw new Failure('cdataOutsideRoot', i);
      const close = text.indexOf(']]>', i + 9);
      if (close < 0) throw new Failure('unclosedCdata', i);
      stats.cdata++;
      append({ kind: 'cdata', raw: text.slice(i, close + 3) });
      i = close + 3;
      continue;
    }

    if (text.startsWith('<!DOCTYPE', i)) {
      if (root !== null || stats.doctype) throw new Failure('misplacedDoctype', i);
      const close = doctypeEnd(text, i + 9);
      if (close < 0) throw new Failure('unclosedDoctype', i);
      const raw = text.slice(i, close + 1);
      stats.doctype = true;
      const open = raw.indexOf('[');
      const subset = open >= 0 ? raw.slice(open) : '';
      const head = open >= 0 ? raw.slice(0, open) : raw;
      if (/[ \t\r\n](SYSTEM|PUBLIC)[ \t\r\n]/.test(head) || subset.includes('%')) {
        stats.entitiesUnchecked = true;
      }
      for (const match of subset.matchAll(/<!ENTITY[ \t\r\n]+([^ \t\r\n%]+)/g)) {
        if (match[1] !== undefined) declared.add(match[1]);
      }
      nodes.push({ kind: 'doctype', raw });
      i = close + 1;
      continue;
    }

    if (text.startsWith('<!', i)) throw new Failure('badMarkup', i);

    if (text.startsWith('</', i)) {
      const name = readName(text, i + 2);
      if (name === null) throw new Failure('badName', i + 2);
      let at = i + 2 + name.length;
      while (at < length && isSpace(text.charCodeAt(at))) at++;
      if (text.charCodeAt(at) !== 62 /* > */) throw new Failure('badEndTag', at, { name });
      const top = stack.pop();
      if (top === undefined) throw new Failure('unexpectedEndTag', i, { name });
      if (top.element.name !== name) {
        throw new Failure('mismatchedTag', i, {
          name,
          expected: top.element.name,
          openedLine: top.line,
        });
      }
      top.element.end = at + 1;
      top.element.contentEnd = i;
      if (stack.length === 0) rootClosed = true;
      i = at + 1;
      continue;
    }

    const name = readName(text, i + 1);
    if (name === null) {
      const next = text.charCodeAt(i + 1);
      throw new Failure(Number.isNaN(next) || isSpace(next) ? 'strayLessThan' : 'badName', i);
    }
    if (stack.length === 0 && root !== null) throw new Failure('multipleRoots', i, { name });
    const element: XmlElement = {
      kind: 'element',
      name,
      attributes: [],
      children: [],
      selfClosing: false,
      start: i,
      end: i,
      contentStart: i,
      contentEnd: i,
    };
    const seen = new Set<string>();
    let at = i + 1 + name.length;
    let closed = false;
    while (at < length) {
      const before = at;
      while (at < length && isSpace(text.charCodeAt(at))) at++;
      if (text.startsWith('/>', at)) {
        element.selfClosing = true;
        at += 2;
        closed = true;
        break;
      }
      if (text.charCodeAt(at) === 62) {
        at += 1;
        closed = true;
        break;
      }
      if (at >= length) break;
      if (at === before) throw new Failure('missingSpace', at);
      const attribute = readName(text, at);
      if (attribute === null) throw new Failure('badAttribute', at);
      at += attribute.length;
      while (at < length && isSpace(text.charCodeAt(at))) at++;
      if (text.charCodeAt(at) !== 61 /* = */) {
        throw new Failure('attributeWithoutValue', at, { name: attribute });
      }
      at++;
      while (at < length && isSpace(text.charCodeAt(at))) at++;
      const quote = text[at];
      if (quote !== '"' && quote !== "'")
        throw new Failure('unquotedAttribute', at, { name: attribute });
      const valueEnd = text.indexOf(quote, at + 1);
      if (valueEnd < 0) throw new Failure('unfinishedTag', i, { name });
      const value = text.slice(at + 1, valueEnd);
      const lt = value.indexOf('<');
      if (lt >= 0) throw new Failure('ltInAttribute', at + 1 + lt, { name: attribute });
      checkReferences(value, at + 1);
      if (seen.has(attribute)) throw new Failure('duplicateAttribute', before, { name: attribute });
      seen.add(attribute);
      if (attribute === 'xmlns' || attribute.startsWith('xmlns:')) stats.namespaces++;
      element.attributes.push({ name: attribute, value, quote });
      at = valueEnd + 1;
    }
    if (!closed) throw new Failure('unfinishedTag', i, { name });

    element.contentStart = at;
    element.contentEnd = at;
    if (root === null) root = element;
    stats.elements++;
    stats.attributes += element.attributes.length;
    names.add(name);
    append(element);
    const depth = stack.length + 1;
    if (depth > MAX_DEPTH) throw new Failure('tooDeep', i);
    if (depth > stats.maxDepth) stats.maxDepth = depth;
    if (element.selfClosing) {
      element.end = at;
      if (stack.length === 0) rootClosed = true;
    } else {
      stack.push({ element, line: lineAt(i) });
    }
    i = at;
  }

  const open = stack[stack.length - 1];
  if (open) {
    throw new Failure('unclosedTag', open.element.start, {
      name: open.element.name,
      openedLine: open.line,
    });
  }
  if (root === null || !rootClosed) throw new Failure('noRoot', length);
  stats.root = root.name;
  stats.distinctNames = names.size;
  return { ok: true, document: { nodes, root }, stats };
}

/** Offset of the > that ends a DOCTYPE, skipping quoted strings, comments and the internal subset. */
function doctypeEnd(text: string, from: number): number {
  let inSubset = false;
  for (let k = from; k < text.length; k++) {
    const ch = text[k];
    if (ch === '"' || ch === "'") {
      const close = text.indexOf(ch, k + 1);
      if (close < 0) return -1;
      k = close;
    } else if (inSubset && text.startsWith('<!--', k)) {
      const close = text.indexOf('-->', k + 4);
      if (close < 0) return -1;
      k = close + 2;
    } else if (ch === '[') {
      inSubset = true;
    } else if (ch === ']') {
      inSubset = false;
    } else if (ch === '>' && !inSubset) {
      return k;
    }
  }
  return -1;
}
