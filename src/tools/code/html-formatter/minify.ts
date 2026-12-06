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
const IS_SPACE = /[ \t\n\f\r]/;
const TAG_NAME = /[^ \t\n\f\r/>]/;

function lower(name: string): string {
  return name.toLowerCase();
}

/** Reads the attributes of a tag starting at `start`. Returns null if the tag never closes. */
function readTag(
  source: string,
  start: number,
): { name: string; attrs: Attr[]; selfClosing: boolean; end: number } | null {
  let i = start + 1;
  let name = '';
  while (i < source.length && TAG_NAME.test(source[i] ?? '')) name += source[i++];
  const attrs: Attr[] = [];
  let selfClosing = false;
  while (i < source.length) {
    const ch = source[i] ?? '';
    if (IS_SPACE.test(ch)) {
      i++;
      continue;
    }
    if (ch === '>') return { name, attrs, selfClosing, end: i + 1 };
    if (ch === '/') {
      selfClosing = source[i + 1] === '>';
      i++;
      continue;
    }
    let attrName = ch;
    i++;
    while (i < source.length && !/[ \t\n\f\r/>=]/.test(source[i] ?? '')) attrName += source[i++];
    let j = i;
    while (j < source.length && IS_SPACE.test(source[j] ?? '')) j++;
    if (source[j] !== '=') {
      attrs.push({ name: attrName, quote: '', value: null });
      continue;
    }
    j++;
    while (j < source.length && IS_SPACE.test(source[j] ?? '')) j++;
    const quote = source[j];
    if (quote === '"' || quote === "'") {
      const close = source.indexOf(quote, j + 1);
      if (close === -1) return null;
      attrs.push({ name: attrName, quote, value: source.slice(j + 1, close) });
      i = close + 1;
    } else {
      let value = '';
      while (j < source.length && !/[ \t\n\f\r>]/.test(source[j] ?? '')) value += source[j++];
      attrs.push({ name: attrName, quote: '', value });
      i = j;
    }
    selfClosing = false;
  }
  return null;
}

/** Finds `</name` (any case) followed by whitespace, `/` or `>`. */
function findEndTag(source: string, haystack: string, name: string, from: number): number {
  let at = haystack.indexOf(`</${name}`, from);
  while (at !== -1) {
    const after = source[at + 2 + name.length];
    if (after === undefined || after === '>' || after === '/' || IS_SPACE.test(after)) return at;
    at = haystack.indexOf(`</${name}`, at + 1);
  }
  return -1;
}

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  // Lower-cased once, for finding end tags in any case. ASCII only, so that
  // every offset still matches the source (toLowerCase can change lengths).
  const lowered = source.replace(/[A-Z]+/g, (run) => run.toLowerCase());
  let text = '';
  let i = 0;
  const flush = () => {
    if (text) tokens.push({ kind: 'text', value: text });
    text = '';
  };
  while (i < source.length) {
    const ch = source[i];
    if (ch !== '<') {
      const next = source.indexOf('<', i);
      const end = next === -1 ? source.length : next;
      text += source.slice(i, end);
      i = end;
      continue;
    }
    if (source.startsWith('<!--', i)) {
      // Browsers end "<!-->" and "<!--->" right there, as empty comments.
      const abrupt = /^<!---?>/.exec(source.slice(i, i + 6));
      const close = abrupt ? i + abrupt[0].length - 3 : source.indexOf('-->', i + 4);
      const end = close === -1 ? source.length : close + 3;
      flush();
      tokens.push({ kind: 'comment', raw: source.slice(i, end), at: i });
      i = end;
      continue;
    }
    if (source.startsWith('<![CDATA[', i)) {
      const close = source.indexOf(']]>', i + 9);
      const end = close === -1 ? source.length : close + 3;
      flush();
      tokens.push({ kind: 'verbatim', raw: source.slice(i, end) });
      i = end;
      continue;
    }
    if (source[i + 1] === '!' || source[i + 1] === '?') {
      const close = source.indexOf('>', i + 2);
      const end = close === -1 ? source.length : close + 1;
      flush();
      tokens.push({ kind: 'verbatim', raw: source.slice(i, end).replace(HTML_SPACE, ' ') });
      i = end;
      continue;
    }
    if (source[i + 1] === '/' && /[A-Za-z]/.test(source[i + 2] ?? '')) {
      const close = source.indexOf('>', i + 2);
      if (close === -1) {
        text += source.slice(i);
        break;
      }
      const name = /^[^ \t\n\f\r/>]+/.exec(source.slice(i + 2, close))?.[0] ?? '';
      flush();
      tokens.push({ kind: 'close', name });
      i = close + 1;
      continue;
    }
    if (/[A-Za-z]/.test(source[i + 1] ?? '')) {
      const tag = readTag(source, i);
      if (!tag) {
        text += source.slice(i);
        break;
      }
      flush();
      tokens.push({ kind: 'open', name: tag.name, attrs: tag.attrs, selfClosing: tag.selfClosing });
      i = tag.end;
      const name = lower(tag.name);
      // In HTML a "/>" does not close these elements; their content follows.
      if (RAW_TEXT.has(name)) {
        const close = findEndTag(source, lowered, name, i);
        const end = close === -1 ? source.length : close;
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
    text += ch;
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
  let out = '';
  let preserveDepth = 0;
  for (let index = 0; index < kept.length; index++) {
    const token = kept[index];
    if (!token) continue;
    switch (token.kind) {
      case 'text': {
        if (preserveDepth > 0) {
          out += token.value;
          break;
        }
        let value = token.value.replace(HTML_SPACE, ' ');
        // A script or style is not displayed, so the words on either side of
        // it meet: in "a <script></script> b" one of the spaces must stay.
        const words = value.trim() !== '';
        const trims = (next: Token | undefined) => isBoundary(next) && !(words && isHidden(next));
        if (trims(kept[index - 1])) value = value.replace(/^ /, '');
        if (trims(kept[index + 1])) value = value.replace(/ $/, '');
        out += value;
        break;
      }
      case 'comment':
      case 'verbatim':
        out += token.raw;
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
        out += `<${token.name}${serializeAttrs(attrs)}${token.selfClosing ? '/' : ''}>`;
        if (PRESERVE.has(name) && !token.selfClosing) preserveDepth++;
        break;
      }
      case 'close': {
        const name = lower(token.name);
        if (PRESERVE.has(name) && preserveDepth > 0) preserveDepth--;
        out += `</${token.name}>`;
        break;
      }
      case 'raw':
        out += await minifyRaw(token, options, csso, source, warnings);
        break;
    }
  }
  return { output: out, warnings };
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
