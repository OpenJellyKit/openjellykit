import { md5 } from '@noble/hashes/legacy.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { base64ToBytes, bytesToBase64 } from '@/engines/base64';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, ReadoutSection, Tone } from '@/lib/readout';
import { s } from './strings';

/** Most keys listed at once; an authorized_keys file rarely has more than a few dozen. */
export const MAX_KEYS = 1000;

type Algorithm = {
  /** What ssh-keygen calls the key type. */
  label: string;
  /** Reads the key's fields and returns its size in bits. */
  read: (reader: Reader) => number;
};

const CURVE_BITS: Record<string, number> = { nistp256: 256, nistp384: 384, nistp521: 521 };

function ecdsa(curve: string): Algorithm {
  return {
    label: 'ECDSA',
    read: (reader) => {
      const named = reader.text();
      if (named !== curve) throw new KeyFormatError();
      reader.bytes();
      return CURVE_BITS[curve] ?? 0;
    },
  };
}

const ALGORITHMS: Record<string, Algorithm> = {
  'ssh-rsa': {
    label: 'RSA',
    read: (reader) => {
      reader.bytes();
      return bitLength(reader.bytes());
    },
  },
  'ssh-dss': {
    label: 'DSA',
    read: (reader) => {
      const p = reader.bytes();
      reader.bytes();
      reader.bytes();
      reader.bytes();
      return bitLength(p);
    },
  },
  'ecdsa-sha2-nistp256': ecdsa('nistp256'),
  'ecdsa-sha2-nistp384': ecdsa('nistp384'),
  'ecdsa-sha2-nistp521': ecdsa('nistp521'),
  'ssh-ed25519': {
    label: 'ED25519',
    read: (reader) => {
      if (reader.bytes().length !== 32) throw new KeyFormatError();
      return 256;
    },
  },
  'sk-ecdsa-sha2-nistp256@openssh.com': {
    label: 'ECDSA-SK',
    read: (reader) => {
      const bits = ecdsa('nistp256').read(reader);
      reader.bytes();
      return bits;
    },
  },
  'sk-ssh-ed25519@openssh.com': {
    label: 'ED25519-SK',
    read: (reader) => {
      if (reader.bytes().length !== 32) throw new KeyFormatError();
      reader.bytes();
      return 256;
    },
  },
};

const CERT_SUFFIX = '-cert-v01@openssh.com';
const SK_SUFFIX = '@openssh.com';

/** The plain key type a certificate type wraps, or null when it is not a certificate type. */
function certificateBase(type: string): string | null {
  if (!type.endsWith(CERT_SUFFIX)) return null;
  const base = type.slice(0, -CERT_SUFFIX.length);
  return base.startsWith('sk-') ? base + SK_SUFFIX : base;
}

class KeyFormatError extends Error {}

/** Reads the SSH wire encoding (RFC 4251): big-endian lengths before every field. */
class Reader {
  offset = 0;
  constructor(readonly data: Uint8Array) {}

  u32(): number {
    if (this.offset + 4 > this.data.length) throw new KeyFormatError();
    const d = this.data;
    const o = this.offset;
    this.offset += 4;
    return (
      (d[o] ?? 0) * 2 ** 24 + ((d[o + 1] ?? 0) << 16) + ((d[o + 2] ?? 0) << 8) + (d[o + 3] ?? 0)
    );
  }

  u64(): bigint {
    const high = BigInt(this.u32());
    return (high << 32n) + BigInt(this.u32());
  }

  bytes(): Uint8Array {
    const length = this.u32();
    if (this.offset + length > this.data.length) throw new KeyFormatError();
    const out = this.data.subarray(this.offset, this.offset + length);
    this.offset += length;
    return out;
  }

  text(): string {
    return new TextDecoder().decode(this.bytes());
  }

  get done(): boolean {
    return this.offset === this.data.length;
  }
}

function bitLength(magnitude: Uint8Array): number {
  let start = 0;
  while (start < magnitude.length && magnitude[start] === 0) start += 1;
  if (start === magnitude.length) return 0;
  const first = magnitude[start] ?? 0;
  return (magnitude.length - start - 1) * 8 + (32 - Math.clz32(first));
}

function encodeString(value: string): Uint8Array {
  const bytes = new TextEncoder().encode(value);
  const out = new Uint8Array(4 + bytes.length);
  new DataView(out.buffer).setUint32(0, bytes.length);
  out.set(bytes, 4);
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function sha256Fingerprint(blob: Uint8Array): string {
  return `SHA256:${bytesToBase64(sha256(blob)).replace(/=+$/, '')}`;
}

export function md5Fingerprint(blob: Uint8Array): string {
  const hex = Array.from(md5(blob), (byte) => byte.toString(16).padStart(2, '0'));
  return `MD5:${hex.join(':')}`;
}

const FIELD_X = 17;
const FIELD_Y = 9;
const SYMBOLS = ' .o+=*BOX@%&#/^SE';

function border(label: string): string {
  const left = Math.floor((FIELD_X - label.length) / 2);
  const right = Math.max(0, FIELD_X - left - label.length);
  return `+${'-'.repeat(Math.max(0, left))}${label}${'-'.repeat(right)}+`;
}

/**
 * The "drunken bishop" picture OpenSSH draws from a digest: a walk over a
 * 17 by 9 board, two bits per step, counting visits. Two keys with the same
 * picture almost certainly have the same fingerprint.
 */
export function randomart(digest: Uint8Array, title: string, hashName = 'SHA256'): string {
  const top = SYMBOLS.length - 1;
  const field: number[][] = Array.from({ length: FIELD_X }, () =>
    new Array<number>(FIELD_Y).fill(0),
  );
  let x = Math.floor(FIELD_X / 2);
  let y = Math.floor(FIELD_Y / 2);
  const startX = x;
  const startY = y;
  for (const byte of digest) {
    let input = byte;
    for (let step = 0; step < 4; step += 1) {
      x += input & 1 ? 1 : -1;
      y += input & 2 ? 1 : -1;
      x = Math.max(0, Math.min(FIELD_X - 1, x));
      y = Math.max(0, Math.min(FIELD_Y - 1, y));
      const column = field[x]!;
      if ((column[y] ?? 0) < top - 2) column[y] = (column[y] ?? 0) + 1;
      input >>= 2;
    }
  }
  field[startX]![startY] = top - 1;
  field[x]![y] = top;

  const label = `[${title}]`.length <= FIELD_X + 1 ? `[${title}]` : '';
  const rows = [border(label.slice(0, FIELD_X))];
  for (let row = 0; row < FIELD_Y; row += 1) {
    let line = '|';
    for (let column = 0; column < FIELD_X; column += 1) {
      line += SYMBOLS[Math.min(field[column]![row] ?? 0, top)];
    }
    rows.push(`${line}|`);
  }
  rows.push(border(`[${hashName}]`));
  return rows.join('\n');
}

export type Certificate = {
  kind: 'user' | 'host' | 'unknown';
  serial: string;
  keyId: string;
  principals: string[];
  validAfter: bigint;
  validBefore: bigint;
  criticalOptions: string[];
  extensions: string[];
  caLabel: string;
  caBits: number;
  caFingerprint: string;
};

export type SshKey = {
  line: number;
  type: string;
  label: string;
  bits: number;
  comment: string;
  sha256: string;
  md5: string;
  randomart: string;
  certificate?: Certificate;
};

function namesIn(packed: Uint8Array, paired: boolean): string[] {
  const reader = new Reader(packed);
  const names: string[] = [];
  while (!reader.done) {
    names.push(reader.text());
    if (paired) reader.bytes();
  }
  return names;
}

/**
 * Reads one key blob. The certificate's own key is what gets fingerprinted, as ssh-keygen does.
 * A certificate's signing key must be a plain key (OpenSSH refuses a certificate there), which
 * also keeps hostile nesting from exhausting the stack.
 */
export function readKeyBlob(
  blob: Uint8Array,
  allowCertificate = true,
): Omit<SshKey, 'line' | 'comment'> {
  const reader = new Reader(blob);
  const type = reader.text();
  const base = certificateBase(type);
  if (base && !allowCertificate) throw new KeyFormatError();
  const algorithm = ALGORITHMS[base ?? type];
  if (!algorithm) throw new UnknownTypeError(type);

  let plain = blob;
  let certificate: Certificate | undefined;
  if (base) {
    reader.bytes(); // nonce
    const start = reader.offset;
    const bits = algorithm.read(reader);
    plain = concat([encodeString(base), blob.subarray(start, reader.offset)]);
    const serial = reader.u64();
    const kind = reader.u32();
    const keyId = reader.text();
    const principals = namesIn(reader.bytes(), false);
    const validAfter = reader.u64();
    const validBefore = reader.u64();
    const criticalOptions = namesIn(reader.bytes(), true);
    const extensions = namesIn(reader.bytes(), true);
    reader.bytes(); // reserved
    const caBlob = reader.bytes();
    reader.bytes(); // signature
    const ca = readKeyBlob(caBlob, false);
    certificate = {
      kind: kind === 1 ? 'user' : kind === 2 ? 'host' : 'unknown',
      serial: serial.toString(),
      keyId,
      principals,
      validAfter,
      validBefore,
      criticalOptions,
      extensions,
      caLabel: ca.label,
      caBits: ca.bits,
      caFingerprint: ca.sha256,
    };
    const digest = sha256(plain);
    return {
      type,
      label: algorithm.label,
      bits,
      sha256: sha256Fingerprint(plain),
      md5: md5Fingerprint(plain),
      randomart: randomart(digest, `${algorithm.label} ${bits}`),
      certificate,
    };
  }

  const bits = algorithm.read(reader);
  if (!reader.done) throw new KeyFormatError();
  return {
    type,
    label: algorithm.label,
    bits,
    sha256: sha256Fingerprint(plain),
    md5: md5Fingerprint(plain),
    randomart: randomart(sha256(plain), `${algorithm.label} ${bits}`),
  };
}

class UnknownTypeError extends Error {
  constructor(readonly type: string) {
    super(type);
  }
}

/** Splits a line on whitespace, keeping quoted option values such as command="a b" whole. */
function tokens(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index] ?? '';
    if (char === '\\' && quoted) {
      current += char + (line[index + 1] ?? '');
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
      current += char;
    } else if (!quoted && /\s/.test(char)) {
      if (current) out.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  if (current) out.push(current);
  return out;
}

const TYPE_LIKE = /^(ssh-|ecdsa-|sk-)[A-Za-z0-9@.-]+$/;
const BASE64_LIKE = /^[A-Za-z0-9+/]{16,}={0,3}$/;

function decodeKey(line: number, declared: string | null, base64: string, comment: string): SshKey {
  let blob: Uint8Array;
  try {
    blob = base64ToBytes(base64);
  } catch {
    throw new ToolError(s.badBase64(line));
  }
  try {
    const key = readKeyBlob(blob);
    if (declared && declared !== key.type) {
      throw new ToolError(s.typeMismatch(line, declared, key.type));
    }
    return { line, comment, ...key };
  } catch (error) {
    if (error instanceof UnknownTypeError) throw new ToolError(s.unknownType(line, error.type));
    if (error instanceof KeyFormatError) throw new ToolError(s.truncated(line));
    throw error;
  }
}

const BEGIN_SSH2 = '---- BEGIN SSH2 PUBLIC KEY ----';
const END_SSH2 = '---- END SSH2 PUBLIC KEY ----';

/** Reads an RFC 4716 block: headers ("Comment: …", continued with a backslash), then Base64. */
function readRfc4716(body: string, line: number): SshKey {
  const lines = body.split('\n').map((text) => text.trim());
  let comment = '';
  const data: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    let text = lines[index] ?? '';
    if (!text) continue;
    if (data.length === 0 && /^[\x21-\x39\x3b-\x7e]{1,64}:/.test(text)) {
      while (text.endsWith('\\') && index + 1 < lines.length) {
        index += 1;
        text = text.slice(0, -1) + (lines[index] ?? '');
      }
      const colon = text.indexOf(':');
      if (text.slice(0, colon).toLowerCase() === 'comment') {
        comment = text
          .slice(colon + 1)
          .trim()
          .replace(/^"(.*)"$/, '$1');
      }
      continue;
    }
    data.push(text);
  }
  return decodeKey(line, null, data.join(''), comment);
}

export type ParseResult = { keys: SshKey[]; problems: string[]; total: number };

/**
 * Finds every public key in pasted text or a file: single .pub lines,
 * authorized_keys lines with options in front, known_hosts lines with host
 * names in front, and RFC 4716 blocks.
 */
export function parseKeys(text: string): ParseResult {
  const normalized = text.replace(/\r\n?/g, '\n');
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(normalized)) throw new ToolError(s.privateKey);

  const keys: SshKey[] = [];
  const problems: string[] = [];
  let total = 0;
  const take = (read: () => SshKey) => {
    total += 1;
    if (keys.length >= MAX_KEYS) return;
    try {
      keys.push(read());
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      problems.push(error.message);
    }
  };

  // Blank out RFC 4716 blocks, keeping their line breaks so later line numbers stay right.
  // Scanned with indexOf over disjoint slices between BEGIN markers so unclosed BEGINs stay O(N).
  let counted = 0;
  let line = 1;
  let cursor = 0;
  const restParts: string[] = [];
  for (;;) {
    const begin = normalized.indexOf(BEGIN_SSH2, cursor);
    if (begin === -1) {
      if (cursor > 0) restParts.push(normalized.slice(cursor));
      break;
    }
    const bodyStart = begin + BEGIN_SSH2.length;
    const nextBegin = normalized.indexOf(BEGIN_SSH2, bodyStart);
    const limit = nextBegin === -1 ? normalized.length : nextBegin;
    const segment = normalized.slice(bodyStart, limit);
    const relEnd = segment.indexOf(END_SSH2);
    if (relEnd === -1) {
      if (nextBegin === -1) {
        if (cursor > 0) restParts.push(normalized.slice(cursor));
        break;
      }
      restParts.push(normalized.slice(cursor, nextBegin));
      cursor = nextBegin;
      continue;
    }
    restParts.push(normalized.slice(cursor, begin));
    for (let at = normalized.indexOf('\n', counted); at !== -1 && at < begin;) {
      line += 1;
      at = normalized.indexOf('\n', at + 1);
    }
    counted = begin;
    const start = line;
    const body = segment.slice(0, relEnd);
    take(() => readRfc4716(body, start));
    const blockEnd = bodyStart + relEnd + END_SSH2.length;
    let newlines = 0;
    for (let at = normalized.indexOf('\n', begin); at !== -1 && at < blockEnd;) {
      newlines += 1;
      at = normalized.indexOf('\n', at + 1);
    }
    if (newlines > 0) restParts.push('\n'.repeat(newlines));
    cursor = blockEnd;
  }
  const rest = cursor === 0 ? normalized : restParts.join('');

  rest.split('\n').forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const parts = tokens(line);
    for (let at = 0; at < parts.length - 1; at += 1) {
      const type = parts[at] ?? '';
      const data = parts[at + 1] ?? '';
      if (TYPE_LIKE.test(type) && BASE64_LIKE.test(data)) {
        const comment = line.slice(line.lastIndexOf(data) + data.length).trim();
        take(() => decodeKey(index + 1, type, data, comment));
        return;
      }
    }
  });

  keys.sort((a, b) => a.line - b.line);
  if (keys.length === 0) {
    if (problems[0]) throw new ToolError(problems[0]);
    if (/-----BEGIN [A-Z ]*PUBLIC KEY-----/.test(normalized)) throw new ToolError(s.pemKey);
    throw new ToolError(s.nothingFound);
  }
  return { keys, problems, total };
}

const NEVER = 0xffff_ffff_ffff_ffffn;

/** A certificate time: seconds since 1970 in UTC, with OpenSSH's "always" and "forever". */
export function certificateTime(seconds: bigint, end: boolean): string {
  if (!end && seconds === 0n) return s.always;
  if (end && seconds >= NEVER) return s.forever;
  const millis = Number(seconds) * 1000;
  if (!Number.isFinite(millis) || millis > 8.64e15) return s.forever;
  return new Date(millis).toISOString().replace(/\.000Z$/, 'Z');
}

function notesFor(key: SshKey): ReadoutSection[] {
  const notes: { tone: Tone; text: string }[] = [];
  if (key.label === 'RSA' && key.bits < 2048)
    notes.push({ tone: 'danger', text: s.rsaWeak(key.bits) });
  if (key.label === 'DSA') notes.push({ tone: 'danger', text: s.dsaWeak });
  if (key.label.endsWith('-SK')) notes.push({ tone: 'info', text: s.securityKey });
  return notes.map((note) => ({ kind: 'note', ...note }));
}

function certificateSection(certificate: Certificate): ReadoutSection[] {
  const kind =
    certificate.kind === 'user' ? s.userCert : certificate.kind === 'host' ? s.hostCert : '';
  const rows: ReadoutRow[] = [
    ...(kind ? [{ label: s.certKind, value: kind }] : []),
    { label: s.keyId, value: certificate.keyId, mono: true },
    { label: s.serial, value: certificate.serial, mono: true },
    {
      label: s.principals,
      value: certificate.principals.length ? certificate.principals.join(', ') : s.anyPrincipal,
    },
    { label: s.validFrom, value: certificateTime(certificate.validAfter, false), mono: true },
    { label: s.validUntil, value: certificateTime(certificate.validBefore, true), mono: true },
    {
      label: s.criticalOptions,
      value: certificate.criticalOptions.join(', ') || s.noneListed,
    },
    { label: s.extensions, value: certificate.extensions.join(', ') || s.noneListed },
    {
      label: s.signedBy,
      value: certificate.caFingerprint,
      mono: true,
      copy: true,
      hint: s.keySummary(certificate.caLabel, certificate.caBits),
    },
  ];
  return [
    { kind: 'rows', title: s.certificate, rows },
    { kind: 'note', tone: 'info', text: s.certNote },
  ];
}

export function fingerprintReadout(result: ParseResult): Readout {
  const problems: ReadoutSection[] = result.problems.map((text) => ({
    kind: 'note',
    tone: 'warn',
    text,
  }));
  if (result.total > result.keys.length + result.problems.length) {
    problems.push({ kind: 'note', tone: 'info', text: s.tooMany(MAX_KEYS, result.total) });
  }

  const [only] = result.keys;
  if (only && result.keys.length === 1) {
    return {
      summary: { tone: 'ok', text: s.keySummary(only.label, only.bits) },
      sections: [
        {
          kind: 'rows',
          rows: [
            { label: s.sha256, value: only.sha256, mono: true, copy: true },
            { label: s.md5, value: only.md5, mono: true, copy: true },
            { label: s.type, value: only.type, mono: true },
            { label: s.size, value: s.bits(only.bits) },
            { label: s.comment, value: only.comment || s.noComment },
          ],
        },
        ...notesFor(only),
        ...(only.certificate ? certificateSection(only.certificate) : []),
        { kind: 'code', title: s.randomart, text: only.randomart },
        ...problems,
      ],
    };
  }

  return {
    summary: { tone: 'ok', text: s.keysFound(result.keys.length) },
    sections: [
      {
        kind: 'table',
        title: s.keys,
        columns: [s.line, s.type, s.size, s.sha256, s.md5, s.comment],
        rows: result.keys.map((key) => [
          String(key.line),
          key.certificate ? s.certificateOf(key.label) : key.label,
          String(key.bits),
          key.sha256,
          key.md5,
          key.comment,
        ]),
        numeric: [0, 2],
      },
      ...result.keys.flatMap((key) =>
        notesFor(key).map((note) =>
          note.kind === 'note' ? { ...note, text: s.onLine(key.line, note.text) } : note,
        ),
      ),
      ...problems,
    ],
  };
}
