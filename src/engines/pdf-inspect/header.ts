/* eslint-disable toolbox/no-hardcoded-strings -- every string here is PDF syntax (dictionary keys, names, operators) or test data, not text anyone reads. */
/**
 * Facts read straight from the bytes, without a PDF parser: the header, the
 * linearization dictionary, the number of saved revisions and the encryption
 * dictionary. These must work even when the file is encrypted and pdf-lib
 * cannot open it, so they never depend on it.
 */
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type Linearization = {
  /** File length the dictionary declares (`/L`). */
  declaredLength: number | null;
  /** False when the file was changed after it was linearized: fast web view no longer applies. */
  matchesFile: boolean;
  /** Page count the dictionary declares (`/N`). */
  pageCount: number | null;
};

export type EncryptionMethod = 'rc4' | 'aes' | 'none' | 'unknown';

export type Permissions = {
  print: boolean;
  modify: boolean;
  copy: boolean;
  annotate: boolean;
  /** Null for revision 2 handlers, which have no separate bit. */
  fillForms: boolean | null;
  accessibility: boolean | null;
  assemble: boolean | null;
  printHighQuality: boolean | null;
};

export type EncryptionFacts = {
  /** Security handler, usually `Standard` (passwords); `Adobe.PubSec` uses certificates. */
  filter: string | null;
  version: number | null;
  revision: number | null;
  method: EncryptionMethod;
  /** Key length in bits, when it can be worked out. */
  keyBits: number | null;
  permissions: Permissions | null;
  /** False when the XMP metadata was left readable (`/EncryptMetadata false`). */
  encryptsMetadata: boolean;
};

export type HeaderFacts = {
  /** Version in the `%PDF-x.y` header, such as `"1.7"`. */
  version: string;
  /** Bytes of junk before the header; 0 for a clean file. */
  headerOffset: number;
  byteLength: number;
  linearization: Linearization | null;
  /** Saved revisions: 1 for a file written once, more for each incremental update. */
  revisions: number;
  encryption: EncryptionFacts | null;
};

const HEADER_WINDOW = 1024;
const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const PDF_MARK = ascii('%PDF-');
const EOF_MARK = ascii('%%EOF');
const ENCRYPT_KEY = ascii('/Encrypt');

export function latin1(bytes: Uint8Array, start = 0, end = bytes.length): string {
  let text = '';
  const stop = Math.min(end, bytes.length);
  for (let i = Math.max(0, start); i < stop; i += 0x2000) {
    text += String.fromCharCode(...bytes.subarray(i, Math.min(stop, i + 0x2000)));
  }
  return text;
}

export function indexOfBytes(
  bytes: Uint8Array,
  pattern: Uint8Array,
  from = 0,
  to = bytes.length,
): number {
  const first = pattern[0];
  const last = Math.min(to, bytes.length) - pattern.length;
  outer: for (let i = Math.max(0, from); i <= last; i += 1) {
    if (bytes[i] !== first) continue;
    for (let j = 1; j < pattern.length; j += 1) if (bytes[i + j] !== pattern[j]) continue outer;
    return i;
  }
  return -1;
}

function lastIndexOfBytes(bytes: Uint8Array, pattern: Uint8Array, before = bytes.length): number {
  const first = pattern[0];
  outer: for (let i = Math.min(before, bytes.length) - pattern.length; i >= 0; i -= 1) {
    if (bytes[i] !== first) continue;
    for (let j = 1; j < pattern.length; j += 1) if (bytes[i + j] !== pattern[j]) continue outer;
    return i;
  }
  return -1;
}

function countBytes(bytes: Uint8Array, pattern: Uint8Array): number {
  let count = 0;
  for (let at = indexOfBytes(bytes, pattern); at >= 0; at = indexOfBytes(bytes, pattern, at + 1)) {
    count += 1;
  }
  return count;
}

type Token = string;

/** Splits PDF dictionary text into tokens; strings are kept as one opaque token. */
export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i] as string;
    if (/\s/.test(c)) {
      i += 1;
    } else if (c === '%') {
      while (i < text.length && text[i] !== '\n' && text[i] !== '\r') i += 1;
    } else if (text.startsWith('<<', i) || text.startsWith('>>', i)) {
      tokens.push(text.slice(i, i + 2));
      i += 2;
    } else if (c === '[' || c === ']' || c === '{' || c === '}') {
      tokens.push(c);
      i += 1;
    } else if (c === '(') {
      let depth = 0;
      const start = i;
      for (; i < text.length; i += 1) {
        const d = text[i];
        if (d === '\\') i += 1;
        else if (d === '(') depth += 1;
        else if (d === ')' && --depth === 0) break;
      }
      i += 1;
      tokens.push(text.slice(start, i));
    } else if (c === '<') {
      const end = text.indexOf('>', i);
      const stop = end < 0 ? text.length : end + 1;
      tokens.push(text.slice(i, stop));
      i = stop;
    } else {
      const start = i;
      i += 1;
      while (i < text.length && !/[\s/[\]<>(){}%]/.test(text[i] as string)) i += 1;
      tokens.push(text.slice(start, i));
    }
  }
  return tokens;
}

/** Top-level entries of the dictionary that starts at tokens[0] ("<<"), plus every nested key. */
function readDict(tokens: Token[]): { top: Map<string, Token>; nested: Map<string, Token> } {
  const top = new Map<string, Token>();
  const nested = new Map<string, Token>();
  let depth = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i] as string;
    if (token === '<<' || token === '[') depth += 1;
    else if (token === '>>' || token === ']') {
      depth -= 1;
      if (depth === 0) break;
    } else if (token.startsWith('/') && i + 1 < tokens.length) {
      // At depth 1 every name in key position is a key; its value is skipped so a
      // name value (`/Filter /Standard`) is not read as the next key.
      const value = tokens[i + 1] as string;
      if (depth === 1) {
        const isRef = int(value) !== null && int(tokens[i + 2]) !== null && tokens[i + 3] === 'R';
        if (!top.has(token)) top.set(token, isRef ? `${value} ${tokens[i + 2]} R` : value);
        if (isRef) i += 3;
        else if (value !== '<<' && value !== '[') i += 1;
      } else if (!nested.has(token)) {
        nested.set(token, value);
      }
    }
  }
  return { top, nested };
}

const int = (token: Token | undefined): number | null =>
  token !== undefined && /^[+-]?\d+$/.test(token) ? Number(token) : null;

/** Reads the dictionary text of indirect object "num gen obj", latest revision first. */
function objectText(bytes: Uint8Array, num: number, gen: number): string | null {
  const marker = ascii(`${num} ${gen} obj`);
  let at = lastIndexOfBytes(bytes, marker);
  // "12 0 obj" also matches inside "112 0 obj": require a delimiter before it.
  while (at > 0 && /[0-9]/.test(String.fromCharCode(bytes[at - 1] as number))) {
    at = lastIndexOfBytes(bytes, marker, at);
  }
  if (at < 0) return null;
  return latin1(bytes, at + marker.length, at + marker.length + 8192);
}

function encryptionDictTokens(bytes: Uint8Array): Token[] | null {
  // The trailer (or cross-reference stream) of the latest revision names it last.
  let at = lastIndexOfBytes(bytes, ENCRYPT_KEY);
  while (at >= 0) {
    const after = bytes[at + ENCRYPT_KEY.length];
    // `/EncryptMetadata` shares the prefix; a key ends at a delimiter.
    if (after !== undefined && /[\s/<[]/.test(String.fromCharCode(after))) break;
    at = lastIndexOfBytes(bytes, ENCRYPT_KEY, at);
  }
  if (at < 0) return null;
  const tail = tokenize(latin1(bytes, at + ENCRYPT_KEY.length, at + ENCRYPT_KEY.length + 8192));
  if (tail[0] === '<<') return tail;
  const num = int(tail[0]);
  const gen = int(tail[1]);
  if (num === null || gen === null || tail[2] !== 'R') return null;
  const text = objectText(bytes, num, gen);
  if (text === null) return null;
  const tokens = tokenize(text);
  return tokens[0] === '<<' ? tokens : null;
}

function readPermissions(p: number | null, revision: number | null): Permissions | null {
  if (p === null) return null;
  const bit = (n: number) => (p & (1 << (n - 1))) !== 0;
  const modern = revision !== null && revision >= 3;
  return {
    print: bit(3),
    modify: bit(4),
    copy: bit(5),
    annotate: bit(6),
    fillForms: modern ? bit(9) : null,
    accessibility: modern ? bit(10) : null,
    assemble: modern ? bit(11) : null,
    printHighQuality: modern ? bit(12) : null,
  };
}

export function readEncryption(bytes: Uint8Array): EncryptionFacts | null {
  const tokens = encryptionDictTokens(bytes);
  if (!tokens) return null;
  const { top, nested } = readDict(tokens);
  const filter = top.get('/Filter')?.slice(1) ?? null;
  const version = int(top.get('/V'));
  const revision = int(top.get('/R'));
  const length = int(top.get('/Length'));
  const cfm = nested.get('/CFM')?.slice(1) ?? null;
  let method: EncryptionMethod = 'unknown';
  let keyBits: number | null = null;
  if (version === 1 || version === 0) {
    method = 'rc4';
    keyBits = 40;
  } else if (version === 2 || version === 3) {
    method = 'rc4';
    keyBits = length ?? 40;
  } else if (version === 4) {
    if (cfm === 'AESV2') method = 'aes';
    else if (cfm === 'V2') method = 'rc4';
    else if (cfm === 'None') method = 'none';
    keyBits = method === 'none' ? null : 128;
  } else if (version === 5) {
    method = 'aes';
    keyBits = 256;
  }
  return {
    filter,
    version,
    revision,
    method,
    keyBits,
    permissions: readPermissions(int(top.get('/P')), revision),
    encryptsMetadata: top.get('/EncryptMetadata') !== 'false',
  };
}

function readLinearization(bytes: Uint8Array, headerAt: number): Linearization | null {
  const text = latin1(bytes, headerAt, headerAt + HEADER_WINDOW + 1024);
  const match = /\d+\s+\d+\s+obj\s*(<<[\s\S]*?>>)/.exec(text);
  if (!match || !match[1] || match.index > HEADER_WINDOW) return null;
  const { top } = readDict(tokenize(match[1]));
  if (!top.has('/Linearized')) return null;
  const declaredLength = int(top.get('/L'));
  return {
    declaredLength,
    matchesFile: declaredLength === bytes.length,
    pageCount: int(top.get('/N')),
  };
}

/** Reads the header facts. Throws a ToolError when the bytes are not a PDF. */
export function readPdfHeader(bytes: Uint8Array): HeaderFacts {
  const headerAt = indexOfBytes(bytes, PDF_MARK, 0, HEADER_WINDOW + PDF_MARK.length + 3);
  const version = headerAt < 0 ? null : /^\d\.\d/.exec(latin1(bytes, headerAt + 5, headerAt + 8));
  if (headerAt < 0 || !version) throw new ToolError(s.notAPdf, { detail: s.noHeader });
  const linearization = readLinearization(bytes, headerAt);
  const eofs = countBytes(bytes, EOF_MARK);
  // A linearized file is written with two trailers: the first-page one and the main one.
  const revisions = Math.max(1, eofs - (linearization ? 1 : 0));
  return {
    version: version[0],
    headerOffset: headerAt,
    byteLength: bytes.length,
    linearization,
    revisions,
    encryption: readEncryption(bytes),
  };
}
