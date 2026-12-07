/**
 * A conservative HTML minifier.
 *
 * It reads the document as a stream of tags, text, comments and raw blocks
 * (script, style, textarea, title, CDATA) and writes it back with less in it:
 * ordinary comments go, runs of whitespace become one space, and whitespace
 * that cannot render (next to block-level tags) goes entirely. Anything whose
 * whitespace matters (pre, textarea, script and style when not minified) is
 * copied as it is. Tag and attribute spelling, attribute quotes and the order
 * of everything are kept, so the result means what the original meant.
 */
import { lazyLib } from '@/lib/lazy';
import { s } from './strings';

export type HtmlMinifyOptions = {
  removeComments: boolean;
  minifyCss: boolean;
  minifyJs: boolean;
};

export type HtmlMinifyResult = { output: string; warnings: string[] };

type Attr = { name: string; quote: '"' | "'" | ''; value: string | null };

type Token =
  | { kind: 'text'; value: string }
  | { kind: 'comment'; raw: string; at: number }
  | { kind: 'verbatim'; raw: string }
  | { kind: 'open'; name: string; attrs: Attr[]; selfClosing: boolean }
  | { kind: 'close'; name: string }
  | { kind: 'raw'; parent: string; value: string; attrs: Attr[]; at: number };

/** Elements whose content is not markup: everything up to the matching end tag is one block. */
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed']);
/** Elements whose whitespace is part of their content. */
const PRESERVE = new Set(['pre', 'listing', 'plaintext']);

/**
 * Elements that sit inside a line of text, where a space before or after them
 * is visible. Whitespace next to anything else is invisible and can go.
 * Custom elements (with a hyphen) are treated as inline, since their display
 * is unknown.
 */
const INLINE = new Set([
  'a',
  'abbr',
  'acronym',
  'audio',
  'b',
  'bdi',
  'bdo',
  'big',
  'br',
  'button',
  'canvas',
  'cite',
  'code',
  'data',
  'del',
  'dfn',
  'em',
  'embed',
  'font',
  'i',
  'iframe',
  'img',
  'input',
  'ins',
  'kbd',
  'label',
  'map',
  'mark',
  'math',
  'meter',
  'noscript',
  'object',
  'output',
  'picture',
  'progress',
  'q',
  'rp',
  'rt',
  'ruby',
  's',
  'samp',
  'select',
  'slot',
  'small',
  'span',
  'strike',
  'strong',
  'sub',
  'sup',
  'svg',
  'template',
  'textarea',
  // SVG text runs: the space between "a" and <tspan>b</tspan> shows.
  'textpath',
  'time',
  'tspan',
  'tt',
  'u',
  'var',
  'video',
  'wbr',
]);

const JS_TYPES = new Set([
  '',
  'module',
  'text/javascript',
  'application/javascript',
  'text/ecmascript',
  'application/ecmascript',
  'application/x-javascript',
  'text/jscript',
]);

// HTML whitespace. Not \s: a no-break space is content and must stay.
const HTML_SPACE = /[ \t\n\f\r]+/g;

function isHtmlSpaceCode(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 12 || code === 13;
}

function isAsciiLetterCode(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function lower(name: string): string {
  return name.toLowerCase();
}

/** Reads the attributes of a tag starting at `start`. Returns null if the tag never closes. */
function readTag(
  source: string,
  start: number,
): { name: string; attrs: Attr[]; selfClosing: boolean; end: number } | null {
  const len = source.length;
  let i = start + 1;
  const nameStart = i;
  while (i < len) {
    const code = source.charCodeAt(i);
    if (isHtmlSpaceCode(code) || code === 47 || code === 62) break;
    i++;
  }
  const name = source.slice(nameStart, i);
  const attrs: Attr[] = [];
  let selfClosing = false;
  while (i < len) {
    const code = source.charCodeAt(i);
    if (isHtmlSpaceCode(code)) {
      i++;
      continue;
    }
    if (code === 62) return { name, attrs, selfClosing, end: i + 1 }; // '>'
    if (code === 47) {
      // '/'
      selfClosing = source.charCodeAt(i + 1) === 62;
      i++;
      continue;
    }
    const attrStart = i;
    i++;
    while (i < len) {
      const c = source.charCodeAt(i);
      if (isHtmlSpaceCode(c) || c === 47 || c === 62 || c === 61) break; // space, '/', '>', '='
      i++;
    }
    const attrName = source.slice(attrStart, i);
    let j = i;
    while (j < len && isHtmlSpaceCode(source.charCodeAt(j))) j++;
    if (source.charCodeAt(j) !== 61) {
      attrs.push({ name: attrName, quote: '', value: null });
      continue;
    }
    j++;
    while (j < len && isHtmlSpaceCode(source.charCodeAt(j))) j++;
    const quote = source[j];
    if (quote === '"' || quote === "'") {
      const close = source.indexOf(quote, j + 1);
      if (close === -1) return null;
      attrs.push({ name: attrName, quote, value: source.slice(j + 1, close) });
      i = close + 1;
    } else {
      const valStart = j;
      while (j < len) {
        const c = source.charCodeAt(j);
        if (isHtmlSpaceCode(c) || c === 62) break;
        j++;
      }
      attrs.push({ name: attrName, quote: '', value: source.slice(valStart, j) });
      i = j;
    }
    selfClosing = false;
  }
  return null;
}

/** Finds `</name` (any case) followed by whitespace, `/` or `>`. */
function findEndTag(source: string, haystack: string, name: string, from: number): number {
  const needle = `</${name}`;
  let at = haystack.indexOf(needle, from);
  while (at !== -1) {
    const pos = at + 2 + name.length;
    if (pos >= source.length) return at;
    const after = source.charCodeAt(pos);
    if (after === 62 || after === 47 || isHtmlSpaceCode(after)) return at;
    at = haystack.indexOf(needle, at + 1);
  }
  return -1;
}

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  // Lower-cased once, for finding end tags in any case. ASCII only, so that
  // every offset still matches the source (toLowerCase can change lengths).
  const lowered = source.replace(/[A-Z]+/g, (run) => run.toLowerCase());
  const textParts: string[] = [];
  let i = 0;
  const len = source.length;
  const flush = () => {
    if (textParts.length === 1) {
      tokens.push({ kind: 'text', value: textParts[0]! });
      textParts.length = 0;
    } else if (textParts.length > 1) {
      tokens.push({ kind: 'text', value: textParts.join('') });
      textParts.length = 0;
    }
  };
  while (i < len) {
    if (source.charCodeAt(i) !== 60) {
      const next = source.indexOf('<', i);
      const end = next === -1 ? len : next;
      textParts.push(source.slice(i, end));
      i = end;
      continue;
    }
    if (source.startsWith('<!--', i)) {
      // Browsers end "<!-->" and "<!--->" right there, as empty comments.
      const abrupt = /^<!---?>/.exec(source.slice(i, i + 6));
      const close = abrupt ? i + abrupt[0].length - 3 : source.indexOf('-->', i + 4);
      const end = close === -1 ? len : close + 3;
      flush();
      tokens.push({ kind: 'comment', raw: source.slice(i, end), at: i });
      i = end;
      continue;
    }
    if (source.startsWith('<![CDATA[', i)) {
      const close = source.indexOf(']]>', i + 9);
      const end = close === -1 ? len : close + 3;
      flush();
      tokens.push({ kind: 'verbatim', raw: source.slice(i, end) });
      i = end;
      continue;
    }
    const nextCode = source.charCodeAt(i + 1);
    if (nextCode === 33 || nextCode === 63) {
      // '!' or '?'
      const close = source.indexOf('>', i + 2);
      const end = close === -1 ? len : close + 1;
      flush();
      tokens.push({ kind: 'verbatim', raw: source.slice(i, end).replace(HTML_SPACE, ' ') });
      i = end;
      continue;
    }
    if (nextCode === 47 && isAsciiLetterCode(source.charCodeAt(i + 2))) {
      const close = source.indexOf('>', i + 2);
      if (close === -1) {
        textParts.push(source.slice(i));
        break;
      }
      let nameEnd = i + 2;
      while (nameEnd < close) {
        const c = source.charCodeAt(nameEnd);
        if (isHtmlSpaceCode(c) || c === 47) break;
        nameEnd++;
      }
      const name = source.slice(i + 2, nameEnd);
      flush();
      tokens.push({ kind: 'close', name });
      i = close + 1;
      continue;
    }
    if (isAsciiLetterCode(nextCode)) {
      const tag = readTag(source, i);
      if (!tag) {
        textParts.push(source.slice(i));
        break;
      }
      flush();
      tokens.push({ kind: 'open', name: tag.name, attrs: tag.attrs, selfClosing: tag.selfClosing });
      i = tag.end;
      const name = lower(tag.name);
      // In HTML a "/>" does not close these elements; their content follows.
      if (RAW_TEXT.has(name)) {
        const close = findEndTag(source, lowered, name, i);
        const end = close === -1 ? len : close;
        tokens.push({
          kind: 'raw',
          parent: name,
          value: source.slice(i, end),
          attrs: tag.attrs,
          at: i,
        });
        i = end;
      }
      continue;
    }
    textParts.push('<');
    i++;
  }
  flush();
  return tokens;
}

function isConditional(comment: string): boolean {
  return (
    /^<!--\[if\b/i.test(comment) ||
    /^<!--<!\[endif\]/i.test(comment) ||
    /<!\[endif\]-->$/i.test(comment)
  );
}

/** A tag next to which whitespace cannot show: anything that is not inline. */
function isBoundary(token: Token | undefined): boolean {
  if (!token) return true;
  if (token.kind === 'open' || token.kind === 'close') {
    const name = lower(token.name);
    return !INLINE.has(name) && !name.includes('-');
  }
  if (token.kind === 'raw') return !INLINE.has(token.parent);
  return token.kind === 'verbatim' && /^<!doctype/i.test(token.raw);
}

function isHidden(token: Token | undefined): boolean {
  return (
    (token?.kind === 'open' || token?.kind === 'close') &&
    (lower(token.name) === 'script' || lower(token.name) === 'style')
  );
}

function attrValue(attrs: Attr[], name: string): string | null {
  const found = attrs.find((attr) => lower(attr.name) === name);
  return found ? (found.value ?? '') : null;
}

function lineAt(source: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < source.length; i++) if (source[i] === '\n') line++;
  return line;
}

const loadCsso = lazyLib(() => import('csso'));
const loadTerser = lazyLib(() => import('terser'));

type Csso = Awaited<ReturnType<typeof loadCsso>>;

function cssParses(csso: Csso, css: string, context: 'stylesheet' | 'declarationList'): boolean {
  let ok = true;
  csso.syntax.parse(css, {
    context,
    onParseError: () => {
      ok = false;
    },
  });
  return ok;
}

function serializeAttrs(attrs: Attr[]): string {
  return attrs
    .map((attr) =>
      attr.value === null
        ? ` ${attr.name}`
        : ` ${attr.name}=${attr.quote}${attr.value}${attr.quote}`,
    )
    .join('');
}

export async function minifyHtml(
  source: string,
  options: HtmlMinifyOptions,
): Promise<HtmlMinifyResult> {
  const warnings: string[] = [];
  const tokens = tokenize(source);
  const csso = options.minifyCss ? await loadCsso() : null;

  // Pass 1: drop comments, then join the text on either side of each one.
  const kept: Token[] = [];
  for (const token of tokens) {
    if (token.kind === 'comment' && options.removeComments && !isConditional(token.raw)) continue;
    const last = kept[kept.length - 1];
    if (token.kind === 'text' && last?.kind === 'text') {
      last.value += token.value;
      continue;
    }
    kept.push(token);
  }

  // Pass 2: write it back out.
  const out: string[] = [];
  let preserveDepth = 0;
  for (let index = 0; index < kept.length; index++) {
    const token = kept[index];
    if (!token) continue;
    switch (token.kind) {
      case 'text': {
        if (preserveDepth > 0) {
          out.push(token.value);
          break;
        }
        let value = token.value.replace(HTML_SPACE, ' ');
        // A script or style is not displayed, so the words on either side of
        // it meet: in "a <script></script> b" one of the spaces must stay.
        const words = value.trim() !== '';
        const trims = (next: Token | undefined) => isBoundary(next) && !(words && isHidden(next));
        if (trims(kept[index - 1])) value = value.replace(/^ /, '');
        if (trims(kept[index + 1])) value = value.replace(/ $/, '');
        if (value) out.push(value);
        break;
      }
      case 'comment':
      case 'verbatim':
        out.push(token.raw);
        break;
      case 'open': {
        const name = lower(token.name);
        let attrs = token.attrs;
        if (csso) {
          attrs = attrs.map((attr) => {
            if (lower(attr.name) !== 'style' || !attr.value || attr.value.includes('&'))
              return attr;
            if (!cssParses(csso, attr.value, 'declarationList')) return attr;
            const css = csso.minifyBlock(attr.value).css;
            if (attr.quote === '' || css.includes(attr.quote)) return attr;
            return { ...attr, value: css };
          });
        }
        out.push(`<${token.name}${serializeAttrs(attrs)}${token.selfClosing ? '/' : ''}>`);
        if (PRESERVE.has(name) && !token.selfClosing) preserveDepth++;
        break;
      }
      case 'close': {
        const name = lower(token.name);
        if (PRESERVE.has(name) && preserveDepth > 0) preserveDepth--;
        out.push(`</${token.name}>`);
        break;
      }
      case 'raw':
        out.push(await minifyRaw(token, options, csso, source, warnings));
        break;
    }
  }
  return { output: out.join(''), warnings };
}

async function minifyRaw(
  token: Extract<Token, { kind: 'raw' }>,
  options: HtmlMinifyOptions,
  csso: Csso | null,
  source: string,
  warnings: string[],
): Promise<string> {
  const { parent, value } = token;
  if (value.trim() === '' && (parent === 'script' || parent === 'style')) return '';
  if (parent === 'style' && csso) {
    const type = lower(attrValue(token.attrs, 'type') ?? '').trim();
    if (type !== '' && type !== 'text/css') return value;
    if (!cssParses(csso, value, 'stylesheet')) {
      warnings.push(s.styleKept(lineAt(source, token.at)));
      return value;
    }
    return csso.minify(value).css;
  }
  if (parent === 'script' && options.minifyJs) {
    const type = lower(attrValue(token.attrs, 'type') ?? '').trim();
    if (!JS_TYPES.has(type)) return value;
    const { minify } = await loadTerser();
    try {
      const result = await minify(value, {
        module: type === 'module',
        format: { inline_script: true, comments: /^!|@license|@preserve/ },
      });
      return result.code ?? value;
    } catch {
      warnings.push(s.scriptKept(lineAt(source, token.at)));
      return value;
    }
  }
  return value;
}
