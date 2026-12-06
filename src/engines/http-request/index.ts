/**
 * HTTP request engine: reads the request form that the code generators share
 * (method, address, header lines, a body of a declared kind) into a checked
 * request, and gives them the quoting they need to write it out as code.
 *
 * Used by the fetch, Axios and HTTPie generators. Each of them decides how to
 * write the request; this engine only makes sure they all read it the same way.
 */
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
export type Method = (typeof METHODS)[number];
export type BodyKind = 'none' | 'json' | 'form' | 'text';

export type Header = { name: string; value: string };

export type RequestBody =
  | { kind: 'json'; raw: string; value: unknown }
  | { kind: 'form'; fields: [name: string, value: string][] }
  | { kind: 'text'; text: string };

export type HttpRequest = {
  method: Method;
  /** The address as a browser would send it: absolute, with unsafe characters escaped. */
  url: string;
  headers: Header[];
  /** `null` when the form has no body, or an empty one. */
  body: RequestBody | null;
};

export type RequestForm = {
  method: Method;
  url: string;
  headers: string;
  bodyKind: BodyKind;
  body: string;
};

/** JSON nested deeper than this is refused rather than risk the stack. */
export const MAX_JSON_DEPTH = 200;

// RFC 9110 §5.6.2: a header name is a token.
const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

/** Reads and checks the request form. Throws a ToolError for anything a server could not take. */
export function parseRequest(form: RequestForm): HttpRequest {
  return {
    method: form.method,
    url: parseUrl(form.url),
    headers: parseHeaders(form.headers),
    body: parseBody(form.bodyKind, form.body),
  };
}

export function parseUrl(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) throw new ToolError(s.noUrl);
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new ToolError(s.badUrl, { detail: s.badUrlDetail });
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ToolError(s.badScheme(url.protocol.slice(0, -1)), { detail: s.badUrlDetail });
  }
  return url.href;
}

export function parseHeaders(text: string): Header[] {
  const headers: Header[] = [];
  text.split(/\r\n|\r|\n/).forEach((line, index) => {
    if (!line.trim()) return;
    const colon = line.indexOf(':');
    if (colon <= 0 || !line.slice(0, colon).trim()) {
      throw new ToolError(s.badHeaderLine(index + 1), { detail: s.headerFormat });
    }
    const name = line.slice(0, colon).trim();
    if (!TOKEN.test(name)) throw new ToolError(s.badHeaderName(name), { detail: s.headerNameRule });
    headers.push({ name, value: line.slice(colon + 1).trim() });
  });
  return headers;
}

export function parseBody(kind: BodyKind, text: string): RequestBody | null {
  if (kind === 'none' || !text.trim()) return null;
  if (kind === 'text') return { kind, text };
  if (kind === 'form') {
    const fields: [string, string][] = [];
    for (const line of text.split(/\r\n|\r|\n/)) {
      if (!line.trim()) continue;
      const equals = line.indexOf('=');
      if (equals === 0) throw new ToolError(s.badFormLine(line.trim()));
      if (equals < 0) fields.push([line.trim(), '']);
      else fields.push([line.slice(0, equals).trim(), line.slice(equals + 1)]);
    }
    return { kind, fields };
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ToolError(s.badJson);
  }
  if (jsonDepth(text) > MAX_JSON_DEPTH) throw new ToolError(s.tooDeep(MAX_JSON_DEPTH));
  return { kind, raw: text, value };
}

/** Whether a browser lets this method carry a body. `fetch` throws for GET and HEAD with one. */
export function browserSendsBody(method: Method): boolean {
  return method !== 'GET' && method !== 'HEAD';
}

/** The value of the first header with this name, compared without regard to case. */
export function findHeader(headers: readonly Header[], name: string): string | undefined {
  const wanted = name.toLowerCase();
  return headers.find((header) => header.name.toLowerCase() === wanted)?.value;
}

// The Fetch standard's forbidden request-header names: a browser drops them from a script's request.
const FORBIDDEN = new Set([
  'accept-charset',
  'accept-encoding',
  'access-control-request-headers',
  'access-control-request-method',
  'connection',
  'content-length',
  'cookie',
  'cookie2',
  'date',
  'dnt',
  'expect',
  'host',
  'keep-alive',
  'origin',
  'referer',
  'set-cookie',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'via',
]);

/** Names of the headers a browser will not let a script send. Servers and Node.js send them. */
export function browserForbiddenHeaders(headers: readonly Header[]): string[] {
  return headers
    .map((header) => header.name)
    .filter((name) => {
      const lower = name.toLowerCase();
      return FORBIDDEN.has(lower) || lower.startsWith('proxy-') || lower.startsWith('sec-');
    });
}

/**
 * Joins headers that share a name, which an object literal cannot hold twice.
 * Values are joined with ", " as RFC 9110 allows, except Cookie, whose pairs
 * are joined with "; " (RFC 6265 §5.4). Returns the names that were joined.
 */
export function mergeHeaders(headers: readonly Header[]): {
  headers: Header[];
  merged: string[];
} {
  const byName = new Map<string, Header>();
  const merged: string[] = [];
  for (const header of headers) {
    const key = header.name.toLowerCase();
    const existing = byName.get(key);
    if (!existing) {
      byName.set(key, { ...header });
      continue;
    }
    existing.value += (key === 'cookie' ? '; ' : ', ') + header.value;
    if (!merged.includes(existing.name)) merged.push(existing.name);
  }
  return { headers: [...byName.values()], merged };
}

/** A JavaScript string literal in single quotes. */
export function jsString(value: string): string {
  let out = "'";
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (char === '\\') out += '\\\\';
    else if (char === "'") out += "\\'";
    else if (char === '\n') out += '\\n';
    else if (char === '\r') out += '\\r';
    else if (char === '\t') out += '\\t';
    else if (code < 0x20 || code === 0x7f || code === 0x2028 || code === 0x2029) {
      out += `\\u${code.toString(16).padStart(4, '0')}`;
    } else out += char;
  }
  return `${out}'`;
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/**
 * A property key for an object literal. `__proto__` is written as a computed
 * key, because in a literal the plain form sets the prototype instead of
 * adding a property.
 */
export function jsKey(name: string, alwaysQuote = false): string {
  if (name === '__proto__') return `[${jsString(name)}]`;
  return !alwaysQuote && IDENTIFIER.test(name) ? name : jsString(name);
}

type Token = { type: 'punct' | 'string' | 'number' | 'literal'; text: string };

const TOKENS = /\s+|"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|[{}[\]:,]/gy;

/** Tokens of text already known to be valid JSON. */
function tokenize(raw: string): Token[] {
  const tokens: Token[] = [];
  TOKENS.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKENS.exec(raw)) !== null) {
    const text = match[0];
    const first = text[0] ?? '';
    if (/\s/.test(first)) continue;
    if (first === '"') tokens.push({ type: 'string', text });
    else if (first === '-' || (first >= '0' && first <= '9')) tokens.push({ type: 'number', text });
    else if (/[a-z]/.test(first)) tokens.push({ type: 'literal', text });
    else tokens.push({ type: 'punct', text });
  }
  return tokens;
}

function jsonDepth(raw: string): number {
  let depth = 0;
  let deepest = 0;
  for (const token of tokenize(raw)) {
    if (token.type !== 'punct') continue;
    if (token.text === '{' || token.text === '[') deepest = Math.max(deepest, ++depth);
    else if (token.text === '}' || token.text === ']') depth--;
  }
  return deepest;
}

/**
 * Valid JSON rewritten as a JavaScript literal: two-space indentation, single
 * quotes, keys unquoted where they can be. Numbers keep the digits they were
 * written with.
 */
export function jsonToJs(raw: string, indent = ''): string {
  const tokens = tokenize(raw);
  let position = 0;
  const next = (): Token => tokens[position++] ?? { type: 'punct', text: '' };

  function value(pad: string): string {
    const token = next();
    if (token.type === 'string') return jsString(JSON.parse(token.text) as string);
    if (token.type !== 'punct') return token.text;
    const close = token.text === '{' ? '}' : ']';
    if (tokens[position]?.text === close) {
      position++;
      return token.text + close;
    }
    const inner = `${pad}  `;
    const items: string[] = [];
    for (;;) {
      if (close === '}') {
        const key = JSON.parse(next().text) as string;
        next(); // the colon
        items.push(`${inner}${jsKey(key)}: ${value(inner)}`);
      } else items.push(`${inner}${value(inner)}`);
      if (next().text === close) break;
    }
    return `${token.text}\n${items.join(',\n')},\n${pad}${close}`;
  }

  return value(indent);
}

/** Valid JSON with the whitespace between tokens removed, keeping every string and number as written. */
export function minifyJson(raw: string): string {
  return tokenize(raw)
    .map((token) => token.text)
    .join('');
}

/** Whether the JSON holds an integer that JavaScript cannot represent exactly. */
export function hasUnsafeIntegers(raw: string): boolean {
  return tokenize(raw).some(
    (token) =>
      token.type === 'number' &&
      !/[.eE]/.test(token.text) &&
      !Number.isSafeInteger(Number(token.text)),
  );
}

// A leading = is left out: zsh expands =word to the path of the command named word.
const SHELL_SAFE = /^[A-Za-z0-9_\/.:@%+,^-][A-Za-z0-9_\/.:@%+=,^-]*$/;

/** One argument for a POSIX shell (bash, zsh, sh): left bare when it is safe, otherwise single-quoted. */
export function shellQuote(value: string): string {
  if (SHELL_SAFE.test(value)) return value;
  return `'${value.replace(/'/g, "'\\''")}'`;
}
