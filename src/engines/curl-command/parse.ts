import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { CurlNote, CurlRequest, FormPart, Header, ParsedCurl } from './model';
import { s } from './strings';
import { splitCommand } from './tokenize';
import { curlUrlEncode } from './urlencode';

const SHORT: Record<string, string> = {
  X: 'request',
  H: 'header',
  d: 'data',
  F: 'form',
  u: 'user',
  A: 'user-agent',
  e: 'referer',
  b: 'cookie',
  m: 'max-time',
  o: 'output',
  w: 'write-out',
  x: 'proxy',
  c: 'cookie-jar',
  r: 'range',
  T: 'upload-file',
  D: 'dump-header',
  E: 'cert',
  K: 'config',
  U: 'proxy-user',
  Y: 'speed-limit',
  y: 'speed-time',
  z: 'time-cond',
  C: 'continue-at',
  P: 'ftp-port',
  Q: 'quote',
  t: 'telnet-option',
  s: 'silent',
  S: 'show-error',
  v: 'verbose',
  i: 'include',
  I: 'head',
  L: 'location',
  k: 'insecure',
  G: 'get',
  f: 'fail',
  g: 'globoff',
  N: 'no-buffer',
  O: 'remote-name',
  J: 'remote-header-name',
  R: 'remote-time',
  '#': 'progress-bar',
  '0': 'http1.0',
  '4': 'ipv4',
  '6': 'ipv6',
  j: 'junk-session-cookies',
  n: 'netrc',
  q: 'disable',
  Z: 'parallel',
  V: 'version',
  h: 'help',
};

/** Long options that take a value. Everything else is a switch. */
const TAKES_VALUE = new Set([
  'request',
  'header',
  'data',
  'data-ascii',
  'data-binary',
  'data-raw',
  'data-urlencode',
  'json',
  'form',
  'form-string',
  'user',
  'user-agent',
  'referer',
  'cookie',
  'max-time',
  'connect-timeout',
  'url',
  'output',
  'write-out',
  'proxy',
  'cookie-jar',
  'range',
  'upload-file',
  'dump-header',
  'cert',
  'key',
  'cacert',
  'capath',
  'config',
  'proxy-user',
  'retry',
  'retry-delay',
  'retry-max-time',
  'resolve',
  'connect-to',
  'interface',
  'oauth2-bearer',
  'limit-rate',
  'max-redirs',
  'proxy-header',
  'unix-socket',
  'abstract-unix-socket',
  'output-dir',
  'request-target',
  'aws-sigv4',
  'ciphers',
  'cert-type',
  'key-type',
  'pass',
  'expect100-timeout',
  'keepalive-time',
  'local-port',
  'dns-servers',
  'doh-url',
  'max-filesize',
  'speed-limit',
  'speed-time',
  'time-cond',
  'continue-at',
  'ftp-port',
  'quote',
  'telnet-option',
  'trace',
  'trace-ascii',
  'stderr',
  'netrc-file',
  'hsts',
  'alt-svc',
  'etag-save',
  'etag-compare',
  'variable',
  'url-query',
  'happy-eyeballs-timeout-ms',
  'preproxy',
  'noproxy',
  'socks5',
  'socks5-hostname',
  'tls-max',
  'pinnedpubkey',
  'service-name',
  'mail-from',
  'mail-rcpt',
]);

/** Switches that only change what curl prints or saves locally: nothing to carry over. */
const LOCAL_ONLY = new Set([
  'silent',
  'show-error',
  'verbose',
  'include',
  'output',
  'write-out',
  'dump-header',
  'progress-bar',
  'no-progress-meter',
  'no-buffer',
  'fail',
  'fail-with-body',
  'globoff',
  'no-buffer',
  'remote-name',
  'remote-header-name',
  'remote-time',
  'create-dirs',
  'output-dir',
  'retry',
  'retry-delay',
  'retry-max-time',
  'retry-all-errors',
  'retry-connrefused',
  'stderr',
  'trace',
  'trace-ascii',
  'trace-time',
  'http1.0',
  'http1.1',
  'http2',
  'http2-prior-knowledge',
  'http3',
  'http3-only',
  'ipv4',
  'ipv6',
  'disable',
  'styled-output',
  'path-as-is',
  'tcp-nodelay',
  'tcp-fastopen',
  'raw',
  'basic',
]);

const OTHER_AUTH = new Set(['digest', 'ntlm', 'ntlm-wb', 'negotiate', 'anyauth', 'aws-sigv4']);

const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const SCHEME = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//;

type DataPart = { text: string; join: '&' | '' };

type State = {
  method: string | null;
  urls: string[];
  headers: Header[];
  removed: Set<string>;
  data: DataPart[];
  json: boolean;
  parts: FormPart[];
  user: string | null;
  cookies: string[];
  userAgent: string | null;
  referer: string | null;
  range: string | null;
  bearer: string | null;
  head: boolean;
  get: boolean;
  upload: boolean;
  followRedirects: boolean;
  insecure: boolean;
  compressed: boolean;
  timeoutSeconds: number | null;
  notes: CurlNote[];
};

function addHeader(state: State, raw: string): void {
  if (raw.startsWith('@')) {
    state.notes.push({ kind: 'reads-file', option: '-H', path: raw.slice(1) });
    return;
  }
  const colon = raw.indexOf(':');
  const semicolon = raw.indexOf(';');
  // "Name;" sends Name with an empty value; "Name:" with nothing after removes it.
  if (
    semicolon !== -1 &&
    (colon === -1 || semicolon < colon) &&
    raw.slice(semicolon + 1).trim() === ''
  ) {
    const name = raw.slice(0, semicolon).trim();
    if (TOKEN.test(name)) {
      state.headers.push({ name, value: '' });
      return;
    }
  }
  const name = colon === -1 ? '' : raw.slice(0, colon).trim();
  if (!TOKEN.test(name)) {
    state.notes.push({ kind: 'bad-header', header: raw });
    return;
  }
  const value = raw.slice(colon + 1).trim();
  if (value === '') state.removed.add(name.toLowerCase());
  else state.headers.push({ name, value });
}

function addData(state: State, option: string, value: string): void {
  const readsFile = option !== 'data-raw' && option !== 'data-urlencode' && value.startsWith('@');
  if (readsFile)
    state.notes.push({ kind: 'reads-file', option: `--${option}`, path: value.slice(1) });
  if (option === 'data-urlencode') {
    state.data.push({ text: urlencodeArgument(state, value), join: '&' });
    return;
  }
  if (option === 'json') {
    state.json = true;
    state.data.push({ text: value, join: '' });
    return;
  }
  state.data.push({ text: value, join: '&' });
}

/** --data-urlencode takes "content", "=content", "name=content" or "name@file". */
function urlencodeArgument(state: State, value: string): string {
  const equals = value.indexOf('=');
  const at = value.indexOf('@');
  if (at !== -1 && (equals === -1 || at < equals)) {
    state.notes.push({ kind: 'reads-file', option: '--data-urlencode', path: value.slice(at + 1) });
    return value;
  }
  if (equals === -1) return curlUrlEncode(value);
  const name = value.slice(0, equals);
  const content = curlUrlEncode(value.slice(equals + 1));
  return name === '' ? content : `${name}=${content}`;
}

function unquoteFormValue(value: string): string {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\(["\\])/g, '$1');
  }
  return value;
}

/** Splits `path;type=x;filename=y`, honouring a quoted path. */
function splitFormParams(spec: string): { value: string; params: Map<string, string> } {
  const params = new Map<string, string>();
  let value = spec;
  let rest = '';
  if (spec.startsWith('"')) {
    let end = 1;
    while (end < spec.length && spec[end] !== '"') end += spec[end] === '\\' ? 2 : 1;
    value = spec.slice(0, end + 1);
    rest = spec.slice(end + 1);
  } else {
    const semicolon = spec.indexOf(';');
    if (semicolon !== -1) {
      value = spec.slice(0, semicolon);
      rest = spec.slice(semicolon);
    }
  }
  for (const piece of rest.split(';')) {
    const equals = piece.indexOf('=');
    if (equals > 0)
      params.set(
        piece.slice(0, equals).trim().toLowerCase(),
        unquoteFormValue(piece.slice(equals + 1)),
      );
  }
  return { value: unquoteFormValue(value), params };
}

function addForm(state: State, long: string, option: string, value: string): void {
  const equals = value.indexOf('=');
  if (equals === -1) {
    state.notes.push({ kind: 'ignored-option', option: `${option} ${value}` });
    return;
  }
  const name = value.slice(0, equals);
  const content = value.slice(equals + 1);
  if (long === 'form-string' || !(content.startsWith('@') || content.startsWith('<'))) {
    state.parts.push({ kind: 'text', name, value: content });
    return;
  }
  const { value: path, params } = splitFormParams(content.slice(1));
  if (content.startsWith('<')) {
    state.notes.push({ kind: 'reads-file', option, path });
  }
  const part: FormPart = { kind: 'file', name, path };
  const type = params.get('type');
  const filename = params.get('filename');
  if (type) part.type = type;
  if (filename) part.filename = filename;
  state.parts.push(part);
}

function parseSeconds(value: string): number {
  const seconds = Number(value);
  if (value.trim() === '' || !Number.isFinite(seconds) || seconds < 0) {
    throw new ToolError(s.badTimeout(value));
  }
  return seconds;
}

function apply(state: State, long: string, shown: string, value: string | null): void {
  const v = value ?? '';
  switch (long) {
    case 'request':
      if (!TOKEN.test(v)) throw new ToolError(s.badMethod(v));
      state.method = v;
      return;
    case 'header':
      addHeader(state, v);
      return;
    case 'data':
    case 'data-ascii':
    case 'data-binary':
    case 'data-raw':
    case 'data-urlencode':
    case 'json':
      addData(state, long, v);
      return;
    case 'form':
    case 'form-string':
      addForm(state, long, shown, v);
      return;
    case 'user': {
      const colon = v.indexOf(':');
      if (colon === -1) state.notes.push({ kind: 'no-password' });
      state.user = v;
      return;
    }
    case 'user-agent':
      state.userAgent = v;
      return;
    case 'referer':
      state.referer = v.replace(/;auto$/, '');
      return;
    case 'cookie':
      if (v.includes('=')) state.cookies.push(v);
      else state.notes.push({ kind: 'reads-file', option: shown, path: v });
      return;
    case 'range':
      state.range = v;
      return;
    case 'oauth2-bearer':
      state.bearer = v;
      return;
    case 'max-time':
      state.timeoutSeconds = parseSeconds(v);
      return;
    case 'url':
      state.urls.push(v);
      return;
    case 'head':
      state.head = true;
      return;
    case 'get':
      state.get = true;
      return;
    case 'location':
    case 'location-trusted':
      state.followRedirects = true;
      return;
    case 'insecure':
      state.insecure = true;
      return;
    case 'compressed':
      state.compressed = true;
      return;
    case 'upload-file':
      state.upload = true;
      state.notes.push({ kind: 'reads-file', option: shown, path: v });
      return;
    default:
      if (OTHER_AUTH.has(long)) state.notes.push({ kind: 'other-auth', option: `--${long}` });
      else if (!LOCAL_ONLY.has(long)) state.notes.push({ kind: 'ignored-option', option: shown });
  }
}

function applyNegated(state: State, long: string, shown: string): boolean {
  if (!long.startsWith('no-')) return false;
  const base = long.slice(3);
  if (base === 'location') state.followRedirects = false;
  else if (base === 'insecure') state.insecure = false;
  else if (base === 'compressed') state.compressed = false;
  else if (LOCAL_ONLY.has(base) || LOCAL_ONLY.has(long)) return true;
  else state.notes.push({ kind: 'ignored-option', option: shown });
  return true;
}

const KNOWN_LONG = new Set([
  ...TAKES_VALUE,
  ...Object.values(SHORT),
  ...LOCAL_ONLY,
  ...OTHER_AUTH,
  'location-trusted',
  'compressed',
  'insecure',
]);

function isCurl(word: string): boolean {
  const base = word.split(/[\\/]/).pop()?.toLowerCase() ?? '';
  return base === 'curl' || base === 'curl.exe';
}

function finish(state: State): CurlRequest {
  const [first, ...extra] = state.urls;
  if (first === undefined || first.trim() === '') throw new ToolError(s.noUrl);
  for (const url of extra) state.notes.push({ kind: 'extra-url', url });
  if (state.data.length > 0 && state.parts.length > 0) throw new ToolError(s.mixedBody);

  let url = first.trim();
  const scheme = SCHEME.exec(url)?.[1];
  if (scheme === undefined) url = code`http://${url}`;
  else if (!/^https?$/i.test(scheme)) throw new ToolError(s.unsupportedScheme(scheme));

  const headers = state.headers;
  const has = (name: string) =>
    headers.some((header) => header.name.toLowerCase() === name) || state.removed.has(name);
  const addDefault = (name: string, value: string | null) => {
    if (value !== null && !has(name.toLowerCase())) headers.push({ name, value });
  };

  addDefault(code`User-Agent`, state.userAgent);
  addDefault(code`Referer`, state.referer || null);
  addDefault(code`Cookie`, state.cookies.length > 0 ? state.cookies.join('; ') : null);
  addDefault(code`Range`, state.range === null ? null : code`bytes=${state.range}`);
  addDefault(code`Authorization`, state.bearer === null ? null : code`Bearer ${state.bearer}`);

  let text: string | null = null;
  if (state.data.length > 0) {
    text = state.data.map((part, index) => (index === 0 ? '' : part.join) + part.text).join('');
  }

  let body: CurlRequest['body'] = null;
  if (state.get && text !== null) {
    url += (url.includes('?') ? '&' : '?') + text;
  } else if (text !== null) {
    body = { kind: 'raw', text };
    if (state.json) {
      addDefault(code`Content-Type`, 'application/json');
      addDefault(code`Accept`, 'application/json');
    } else {
      addDefault(code`Content-Type`, 'application/x-www-form-urlencoded');
    }
  } else if (state.parts.length > 0) {
    body = { kind: 'multipart', parts: state.parts };
  }

  let method = state.method;
  if (method === null) {
    if (state.head) method = 'HEAD';
    else if (state.upload) method = 'PUT';
    else if (body !== null) method = 'POST';
    else method = 'GET';
  }

  let auth: CurlRequest['auth'] = null;
  if (state.user !== null) {
    const colon = state.user.indexOf(':');
    auth =
      colon === -1
        ? { user: state.user, password: '' }
        : { user: state.user.slice(0, colon), password: state.user.slice(colon + 1) };
  }

  return {
    method,
    url,
    headers,
    body,
    auth,
    followRedirects: state.followRedirects,
    insecure: state.insecure,
    compressed: state.compressed,
    timeoutSeconds: state.timeoutSeconds,
  };
}

/** Reads a curl command line into a request, with notes on what could not be carried over. */
export function parseCurl(command: string): ParsedCurl {
  if (/\^\s*\r?\n/.test(command) || command.includes('^"')) {
    throw new ToolError(s.windowsCmd);
  }
  const { words, truncated } = splitCommand(command.trim().replace(/^\$\s+/, ''));
  const [program, ...args] = words;
  if (program === undefined || !isCurl(program)) throw new ToolError(s.notCurl);

  const state: State = {
    method: null,
    urls: [],
    headers: [],
    removed: new Set(),
    data: [],
    json: false,
    parts: [],
    user: null,
    cookies: [],
    userAgent: null,
    referer: null,
    range: null,
    bearer: null,
    head: false,
    get: false,
    upload: false,
    followRedirects: false,
    insecure: false,
    compressed: false,
    timeoutSeconds: null,
    notes: [],
  };
  if (truncated) state.notes.push({ kind: 'more-commands' });

  let index = 0;
  let optionsEnded = false;
  const takeValue = (shown: string): string => {
    const value = args[index];
    if (value === undefined) throw new ToolError(s.missingValue(shown));
    index += 1;
    return value;
  };

  while (index < args.length) {
    const word = args[index] as string;
    index += 1;
    if (optionsEnded || !word.startsWith('-') || word === '-') {
      state.urls.push(word);
    } else if (word === '--') {
      optionsEnded = true;
    } else if (word.startsWith('--')) {
      const equals = word.indexOf('=');
      const long = (equals === -1 ? word.slice(2) : word.slice(2, equals)).toLowerCase();
      const shown = `--${long}`;
      if (!KNOWN_LONG.has(long)) {
        if (!applyNegated(state, long, shown)) {
          state.notes.push({ kind: 'unknown-option', option: shown });
        }
        continue;
      }
      const value = TAKES_VALUE.has(long)
        ? equals === -1
          ? takeValue(shown)
          : word.slice(equals + 1)
        : null;
      apply(state, long, shown, value);
    } else {
      for (let at = 1; at < word.length; at += 1) {
        const letter = word[at] as string;
        const shown = `-${letter}`;
        const long = SHORT[letter];
        if (long === undefined) {
          state.notes.push({ kind: 'unknown-option', option: shown });
          continue;
        }
        if (TAKES_VALUE.has(long)) {
          const attached = word.slice(at + 1);
          apply(state, long, shown, attached === '' ? takeValue(shown) : attached);
          break;
        }
        apply(state, long, shown, null);
      }
    }
  }

  return { request: finish(state), notes: state.notes };
}
