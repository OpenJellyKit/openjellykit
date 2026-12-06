import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { s } from './strings';

export const MAX_LINES = 1000;
export const MAX_LINE_LENGTH = 1024;

export type Likelihood = 'high' | 'medium' | 'low';

export type Candidate = {
  /** Display name of the algorithm or format. */
  name: string;
  likelihood: Likelihood;
  why: string;
};

export type Encoding =
  'hex' | 'hexUpper' | 'base64' | 'base64url' | 'crypt' | 'ldap' | 'prefixed' | 'other';

export type Identification = {
  /** The string as examined, after trimming and removing a prefix such as 0x. */
  value: string;
  length: number;
  encoding: Encoding;
  /** Size of the digest in bits, when it can be told. */
  bits?: number;
  candidates: Candidate[];
  params: ReadoutRow[];
  notes: string[];
  ignoredPrefix?: string;
  jwt?: boolean;
};

const HEX = /^[0-9a-fA-F]+$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const BASE64URL = /^[A-Za-z0-9_-]+$/;
const CRYPT64 = /^[./0-9A-Za-z]+$/;

type Entry = [name: string, likelihood: Likelihood, why?: string];

/** Plain digests by length in bytes, most common first. */
const BY_BYTES: Record<number, Entry[]> = {
  4: [
    [s.crc32, 'medium', s.whyCrc],
    [s.adler32, 'low', s.whyCrc],
  ],
  8: [
    [s.mysql323, 'medium'],
    [s.crc64, 'low', s.whyCrc],
    [s.fnv64, 'low', s.whyCrc],
  ],
  16: [
    [s.md5, 'high'],
    [s.ntlm, 'medium'],
    [s.md4, 'low'],
    [s.ripemd128, 'low'],
  ],
  20: [
    [s.sha1, 'high'],
    [s.ripemd160, 'medium'],
  ],
  24: [[s.tiger, 'medium']],
  28: [
    [s.sha224, 'high'],
    [s.sha3_224, 'medium'],
    [s.sha512t224, 'low'],
  ],
  32: [
    [s.sha256, 'high'],
    [s.sha3_256, 'medium'],
    [s.keccak256, 'medium', s.whyEthereum],
    [s.blake2s, 'medium'],
    [s.blake3, 'medium'],
    [s.sha512t256, 'low'],
    [s.ripemd256, 'low'],
  ],
  40: [[s.ripemd320, 'medium']],
  48: [
    [s.sha384, 'high'],
    [s.sha3_384, 'medium'],
  ],
  64: [
    [s.sha512, 'high'],
    [s.sha3_512, 'medium'],
    [s.blake2b, 'medium'],
    [s.whirlpool, 'medium'],
  ],
};

/** Fast digests that are a poor way to store a password. */
const FAST = new Set([4, 8, 16, 20, 24, 28, 32, 48, 64]);

function base64Bytes(text: string): number {
  const unpadded = text.replace(/=+$/, '');
  return Math.floor((unpadded.length * 3) / 4);
}

function plainDigest(id: Identification, bytes: number, why: string): boolean {
  const entries = BY_BYTES[bytes];
  if (!entries) return false;
  id.bits = bytes * 8;
  id.candidates = entries.map(([name, likelihood, reason]) => ({
    name,
    likelihood,
    why: reason ?? why,
  }));
  if (FAST.has(bytes) && bytes >= 16) id.notes.push(s.weakNote);
  return true;
}

function row(label: string, value: string, mono = true): ReadoutRow {
  return { label, value, mono };
}

function fmt(value: number): string {
  return formatNumber(value, 0);
}

/** Recognises the formats with a distinctive prefix. Returns true when one matched. */
function prefixed(id: Identification): boolean {
  const v = id.value;
  let m: RegExpExecArray | null;

  if ((m = /^\$(2[abxy]?)\$(\d{2})\$([./A-Za-z0-9]{22})([./A-Za-z0-9]{31})$/.exec(v))) {
    const cost = Number(m[2]);
    id.encoding = 'crypt';
    id.bits = 184;
    id.candidates = [{ name: s.bcrypt, likelihood: 'high', why: s.whyPrefix(`$${m[1]}$`) }];
    id.params = [
      row(s.variant, `$${m[1]}$`),
      row(s.cost, s.costRounds(cost, fmt(2 ** cost))),
      row(s.salt, m[3] ?? ''),
    ];
    id.notes.push(s.saltedNote);
    return true;
  }

  if (
    (m =
      /^(?:(argon2)\$|\$)argon2(id|i|d)\$(?:v=(\d+)\$)?m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(
        v,
      ))
  ) {
    const variant = m[2] ?? '';
    const memory = Number(m[4]);
    id.encoding = 'crypt';
    id.bits = base64Bytes(m[8] ?? '') * 8;
    id.candidates = [
      {
        name: m[1] ? s.djangoArgon2 : s.argon2(variant),
        likelihood: 'high',
        why: s.whyPrefix(m[1] ? 'argon2$' : `$argon2${variant}$`),
      },
    ];
    id.params = [
      row(s.variant, s.argon2(variant)),
      ...(m[3] ? [row(s.version, m[3] === '19' ? '1.3 (19)' : m[3])] : []),
      row(s.memory, s.memoryKib(fmt(memory), formatNumber(memory / 1024, 1))),
      row(s.iterations, fmt(Number(m[5]))),
      row(s.parallelism, fmt(Number(m[6]))),
      row(s.saltLength, s.bytes(base64Bytes(m[7] ?? ''))),
      row(s.hashLength, s.bytes(base64Bytes(m[8] ?? ''))),
    ];
    id.notes.push(s.saltedNote);
    return true;
  }

  if ((m = /^\$scrypt\$ln=(\d+),r=(\d+),p=(\d+)\$([^$]+)\$([A-Za-z0-9+/=]+)$/.exec(v))) {
    const ln = Number(m[1]);
    id.encoding = 'crypt';
    id.bits = base64Bytes(m[5] ?? '') * 8;
    id.candidates = [{ name: s.scrypt, likelihood: 'high', why: s.whyPrefix('$scrypt$') }];
    id.params = [
      row(s.cost, s.costRounds(ln, fmt(2 ** ln))),
      row(s.blockSize, m[2] ?? ''),
      row(s.parallelism, m[3] ?? ''),
    ];
    id.notes.push(s.saltedNote);
    return true;
  }

  const simple: [RegExp, string, string][] = [
    [/^\$7\$[./A-Za-z0-9]{11,}\$[./A-Za-z0-9]{43}$/, s.scrypt, '$7$'],
    [/^\$y\$[./A-Za-z0-9]+\$[./A-Za-z0-9]*\$[./A-Za-z0-9]{43}$/, s.yescrypt, '$y$'],
    [/^\$1\$[^$]{0,8}\$[./A-Za-z0-9]{22}$/, s.md5crypt, '$1$'],
    [/^\$apr1\$[^$]{0,8}\$[./A-Za-z0-9]{22}$/, s.apr1, '$apr1$'],
    [/^\$sha1\$\d+\$[./A-Za-z0-9]{1,64}\$[./A-Za-z0-9]{28}$/, s.sha1crypt, '$sha1$'],
    [/^\$8\$[./A-Za-z0-9]{14}\$[./A-Za-z0-9]{43}$/, s.ciscoType8, '$8$'],
    [/^\$9\$[./A-Za-z0-9]{14}\$[./A-Za-z0-9]{43}$/, s.ciscoType9, '$9$'],
    [/^\$S\$[./A-Za-z0-9]{52}$/, s.drupal7, '$S$'],
    [/^_[./A-Za-z0-9]{19}$/, s.bsdicrypt, '_'],
  ];
  for (const [pattern, name, prefix] of simple) {
    if (pattern.test(v)) {
      id.encoding = 'crypt';
      id.candidates = [{ name, likelihood: 'high', why: s.whyPrefix(prefix) }];
      id.notes.push(s.saltedNote);
      return true;
    }
  }

  if ((m = /^\$([56])\$(?:rounds=(\d+)\$)?([^$]{0,16})\$([./A-Za-z0-9]+)$/.exec(v))) {
    const is512 = m[1] === '6';
    if ((m[4] ?? '').length === (is512 ? 86 : 43)) {
      id.encoding = 'crypt';
      id.bits = is512 ? 512 : 256;
      id.candidates = [
        {
          name: is512 ? s.sha512crypt : s.sha256crypt,
          likelihood: 'high',
          why: s.whyPrefix(`$${m[1]}$`),
        },
      ];
      id.params = [
        row(s.rounds, m[2] ? fmt(Number(m[2])) : s.defaultRounds(fmt(5000))),
        row(s.salt, m[3] ?? ''),
      ];
      id.notes.push(s.saltedNote);
      return true;
    }
  }

  if ((m = /^\$([PH])\$([./A-Za-z0-9])[./A-Za-z0-9]{8}[./A-Za-z0-9]{22}$/.exec(v))) {
    const itoa = './0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
    const log2 = itoa.indexOf(m[2] ?? '');
    id.encoding = 'crypt';
    id.bits = 128;
    id.candidates = [{ name: s.phpass, likelihood: 'high', why: s.whyPrefix(`$${m[1]}$`) }];
    id.params = [row(s.cost, s.costRounds(log2, fmt(2 ** log2)))];
    id.notes.push(s.saltedNote);
    return true;
  }

  if ((m = /^pbkdf2_(sha256|sha1)\$(\d+)\$([^$]+)\$([A-Za-z0-9+/=]+)$/.exec(v))) {
    const digest = m[1] === 'sha1' ? 'SHA1' : 'SHA256';
    id.encoding = 'prefixed';
    id.bits = base64Bytes(m[4] ?? '') * 8;
    id.candidates = [
      { name: s.djangoPbkdf2(digest), likelihood: 'high', why: s.whyPrefix(`pbkdf2_${m[1]}$`) },
    ];
    id.params = [row(s.iterations, fmt(Number(m[2]))), row(s.salt, m[3] ?? '')];
    id.notes.push(s.saltedNote);
    return true;
  }

  if ((m = /^\$pbkdf2(?:-(sha256|sha512))?\$(\d+)\$([./A-Za-z0-9]+)\$([./A-Za-z0-9]+)$/.exec(v))) {
    const digest = (m[1] ?? 'sha1').toUpperCase();
    id.encoding = 'crypt';
    id.candidates = [
      {
        name: s.passlibPbkdf2(digest),
        likelihood: 'high',
        why: s.whyPrefix(`$pbkdf2${m[1] ? `-${m[1]}` : ''}$`),
      },
    ];
    id.params = [row(s.iterations, fmt(Number(m[2])))];
    id.notes.push(s.saltedNote);
    return true;
  }

  if (/^bcrypt_sha256\$\$2[abxy]?\$\d{2}\$[./A-Za-z0-9]{53}$/.test(v)) {
    id.encoding = 'prefixed';
    id.candidates = [
      { name: s.djangoBcrypt, likelihood: 'high', why: s.whyPrefix('bcrypt_sha256$') },
    ];
    id.notes.push(s.saltedNote);
    return true;
  }

  if ((m = /^(sha1|md5)\$([^$]*)\$([0-9a-f]+)$/.exec(v))) {
    const isSha = m[1] === 'sha1';
    if ((m[3] ?? '').length === (isSha ? 40 : 32)) {
      id.encoding = 'prefixed';
      id.bits = isSha ? 160 : 128;
      id.candidates = [
        {
          name: s.djangoLegacy(isSha ? 'SHA-1' : 'MD5'),
          likelihood: 'high',
          why: s.whyPrefix(`${m[1]}$`),
        },
      ];
      id.params = [row(s.salt, m[2] ?? '')];
      return true;
    }
  }

  if ((m = /^\{([A-Z0-9.-]+)\}(.+)$/i.exec(v))) {
    const scheme = (m[1] ?? '').toUpperCase();
    id.encoding = 'ldap';
    id.candidates = [{ name: s.ldap(scheme), likelihood: 'high', why: s.whyPrefix(`{${scheme}}`) }];
    const body = m[2] ?? '';
    const digestBytes: Record<string, number> = {
      SHA: 20,
      SSHA: 20,
      MD5: 16,
      SMD5: 16,
      SHA256: 32,
      SSHA256: 32,
      SHA384: 48,
      SSHA384: 48,
      SHA512: 64,
      SSHA512: 64,
    };
    const digest = digestBytes[scheme];
    if (digest && BASE64.test(body) && body.length % 4 === 0) {
      const total = base64Bytes(body);
      const salted = scheme.startsWith('SS') || scheme === 'SMD5';
      if (salted ? total > digest : total === digest) {
        id.bits = digest * 8;
        if (salted) id.params = [row(s.saltLength, s.bytes(total - digest))];
      }
    }
    return true;
  }

  if ((m = /^\*([0-9A-Fa-f]{40})$/.exec(v))) {
    id.encoding = 'prefixed';
    id.bits = 160;
    id.candidates = [{ name: s.mysql41, likelihood: 'high', why: s.whyPrefix('*') }];
    id.notes.push(s.weakNote);
    return true;
  }

  if (/^md5[0-9a-f]{32}$/.test(v)) {
    id.encoding = 'prefixed';
    id.bits = 128;
    id.candidates = [{ name: s.postgresMd5, likelihood: 'high', why: s.whyPrefix('md5') }];
    return true;
  }

  if ((m = /^SCRAM-SHA-256\$(\d+):([A-Za-z0-9+/=]+)\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/.exec(v))) {
    id.encoding = 'prefixed';
    id.candidates = [
      { name: s.postgresScram, likelihood: 'high', why: s.whyPrefix('SCRAM-SHA-256$') },
    ];
    id.params = [
      row(s.iterations, fmt(Number(m[1]))),
      row(s.saltLength, s.bytes(base64Bytes(m[2] ?? ''))),
    ];
    id.notes.push(s.saltedNote);
    return true;
  }

  if (/^0x0100[0-9A-Fa-f]{48}$/.test(v)) {
    id.encoding = 'prefixed';
    id.candidates = [{ name: s.mssql2005, likelihood: 'high', why: s.whyPrefix('0x0100') }];
    return true;
  }
  if (/^0x0200[0-9A-Fa-f]{136}$/.test(v)) {
    id.encoding = 'prefixed';
    id.candidates = [{ name: s.mssql2012, likelihood: 'high', why: s.whyPrefix('0x0200') }];
    return true;
  }

  if ((m = /^(sha256|sha384|sha512)-([A-Za-z0-9+/]+={0,2})$/.exec(v))) {
    const bytes = { sha256: 32, sha384: 48, sha512: 64 }[m[1] as 'sha256' | 'sha384' | 'sha512'];
    if (base64Bytes(m[2] ?? '') === bytes) {
      const name = { sha256: s.sha256, sha384: s.sha384, sha512: s.sha512 }[
        m[1] as 'sha256' | 'sha384' | 'sha512'
      ];
      id.encoding = 'prefixed';
      id.bits = bytes * 8;
      id.candidates = [{ name: s.sri(name), likelihood: 'high', why: s.whySri }];
      return true;
    }
  }

  return false;
}

/** Identifies one hash string. Never throws: an unknown string has no candidates. */
export function identifyHash(input: string): Identification {
  let value = input.trim();
  const id: Identification = {
    value,
    length: value.length,
    encoding: 'other',
    candidates: [],
    params: [],
    notes: [],
  };

  if (prefixed(id)) return id;

  // A pwdump line: LM hash, colon, NT hash.
  if (/^[0-9a-fA-F]{32}:[0-9a-fA-F]{32}$/.test(value)) {
    id.encoding = /[a-f]/.test(value) ? 'hex' : 'hexUpper';
    id.bits = 256;
    id.candidates = [{ name: s.lmNtPair, likelihood: 'high', why: s.whyAlphabet }];
    id.notes.push(s.pairNote);
    return id;
  }

  if (/^0x[0-9a-fA-F]+$/.test(value)) {
    id.ignoredPrefix = '0x';
    value = value.slice(2);
    id.value = value;
    id.length = value.length;
  }

  if (HEX.test(value) && value.length % 2 === 0) {
    const upper = /[A-F]/.test(value) && !/[a-f]/.test(value);
    id.encoding = upper ? 'hexUpper' : 'hex';
    const bytes = value.length / 2;
    if (plainDigest(id, bytes, s.whyLength(value.length, bytes * 8))) {
      if (bytes === 16 && upper) {
        // LM and NT hashes are conventionally printed in capitals.
        id.candidates = id.candidates.map((c) =>
          c.name === s.ntlm ? { ...c, likelihood: 'high' } : c,
        );
        id.candidates.push({ name: s.lm, likelihood: 'low', why: s.whyUpperLm });
      }
      return id;
    }
  }

  // Three Base64url parts with dots: a JSON Web Token, not a hash.
  if (/^eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(value)) {
    id.jwt = true;
    id.notes.push(s.jwtNote);
    return id;
  }

  if (value.length >= 6 && BASE64.test(value) && value.length % 4 === 0 && !HEX.test(value)) {
    const bytes = base64Bytes(value);
    id.encoding = 'base64';
    if (plainDigest(id, bytes, s.whyBase64(bytes, bytes * 8))) {
      id.candidates = id.candidates.map((c) => ({ ...c, likelihood: demote(c.likelihood) }));
      return id;
    }
  }
  if (value.length >= 6 && BASE64URL.test(value) && !HEX.test(value) && /[-_]/.test(value)) {
    const bytes = base64Bytes(value);
    id.encoding = 'base64url';
    if (plainDigest(id, bytes, s.whyBase64(bytes, bytes * 8))) {
      id.candidates = id.candidates.map((c) => ({ ...c, likelihood: demote(c.likelihood) }));
      return id;
    }
  }

  if (value.length === 13 && CRYPT64.test(value)) {
    id.encoding = 'crypt';
    id.candidates = [{ name: s.descrypt, likelihood: 'medium', why: s.whyAlphabet }];
    return id;
  }

  id.encoding = 'other';
  id.notes.push(s.notHashNote);
  return id;
}

function demote(likelihood: Likelihood): Likelihood {
  // Base64 digests are less common than hex ones, so even the first guess is only "possible".
  return likelihood === 'high' ? 'medium' : 'low';
}

const ENCODING_LABEL: Record<Encoding, string> = {
  hex: s.encHex,
  hexUpper: s.encHexUpper,
  base64: s.encBase64,
  base64url: s.encBase64Url,
  crypt: s.encCrypt,
  ldap: s.encLdap,
  prefixed: s.encPrefixed,
  other: s.encOther,
};

const LIKELIHOOD_LABEL: Record<Likelihood, string> = {
  high: s.high,
  medium: s.medium,
  low: s.low,
};

const LIKELIHOOD_TONE = { high: 'ok', medium: 'info', low: 'neutral' } as const;

function summarise(id: Identification): { tone: 'ok' | 'warn' | 'info'; text: string } {
  const [first, ...rest] = id.candidates;
  if (!first) return { tone: 'warn', text: s.unknown };
  const close = rest.filter((c) => c.likelihood !== 'low').length;
  return close > 0
    ? { tone: 'ok', text: s.oneOf(first.name, rest.length) }
    : { tone: 'ok', text: s.mostLikely(first.name) };
}

function detailReadout(id: Identification): Readout {
  const facts: ReadoutRow[] = [
    row(s.length, s.characters(id.length), false),
    row(s.encoding, ENCODING_LABEL[id.encoding], false),
  ];
  if (id.bits) facts.push(row(s.digestSize, s.bitsAndBytes(id.bits, id.bits / 8), false));

  const sections: ReadoutSection[] = [];
  if (id.candidates.length > 0) {
    sections.push({
      kind: 'rows',
      title: s.candidates,
      rows: id.candidates.map((c) => ({
        label: c.name,
        value: LIKELIHOOD_LABEL[c.likelihood],
        hint: c.why,
        tone: LIKELIHOOD_TONE[c.likelihood],
      })),
    });
  }
  if (id.params.length > 0) sections.push({ kind: 'rows', title: s.parameters, rows: id.params });
  sections.push({ kind: 'rows', title: s.facts, rows: facts });
  if (id.ignoredPrefix) {
    sections.push({ kind: 'note', tone: 'info', text: s.prefixRemoved(id.ignoredPrefix) });
  }
  for (const text of id.notes) {
    sections.push({ kind: 'note', tone: id.jwt ? 'warn' : 'info', text });
  }
  if (id.candidates.length > 1 || (id.candidates.length === 1 && id.encoding === 'crypt')) {
    sections.push({ kind: 'note', tone: 'neutral', text: s.caveat });
  }
  return { summary: summarise(id), sections };
}

function shorten(text: string): string {
  return text.length > 28 ? s.truncated(text.slice(0, 16), text.slice(-8)) : text;
}

/** Splits the pasted text into hashes, one per non-empty line, within the limits. */
export function splitLines(text: string): string[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) throw new ToolError(s.empty);
  if (lines.length > MAX_LINES) throw new ToolError(s.tooManyLines(MAX_LINES));
  lines.forEach((line, index) => {
    if (line.length > MAX_LINE_LENGTH) {
      throw new ToolError(s.lineTooLong(index + 1, MAX_LINE_LENGTH));
    }
  });
  return lines;
}

export function inspect(text: string): Readout {
  const lines = splitLines(text);
  const ids = lines.map(identifyHash);
  const [only] = ids;
  if (only && ids.length === 1) return detailReadout(only);

  const known = ids.filter((id) => id.candidates.length > 0).length;
  return {
    summary: {
      tone: known === ids.length ? 'ok' : 'info',
      text: s.identifiedOf(known, ids.length),
    },
    sections: [
      {
        kind: 'table',
        title: s.table,
        columns: [s.colLine, s.colHash, s.colGuess, s.colOthers],
        numeric: [0],
        rows: ids.map((id, index) => {
          const [first, ...rest] = id.candidates;
          return [
            String(index + 1),
            shorten(id.value),
            first?.name ?? s.unknown,
            rest.length > 0 ? rest.map((c) => c.name).join(s.listJoin) : s.none,
          ];
        }),
      },
      { kind: 'note', tone: 'neutral', text: s.caveat },
    ],
  };
}
