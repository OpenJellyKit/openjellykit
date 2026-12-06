import { base64ToBytes, bytesToBase64 } from '@/engines/base64';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import {
  DerError,
  integerBits,
  nested,
  oidOf,
  readDer,
  smallInteger,
  TAG,
  type Node,
} from './asn1';
import type { Options } from './options';
import { s } from './strings';

/** Most blocks shown from one input; a long certificate chain has a handful. */
export const MAX_BLOCKS = 50;

export type Kind =
  | 'certificate'
  | 'csr'
  | 'crl'
  | 'public-key'
  | 'private-key'
  | 'encrypted-private-key'
  | 'rsa-private-key'
  | 'rsa-public-key'
  | 'ec-private-key'
  | 'dsa-private-key'
  | 'ec-parameters'
  | 'dh-parameters'
  | 'pkcs7'
  | 'pkcs12'
  | 'unknown';

/** The label each kind is written under in PEM (RFC 7468 and OpenSSL's traditional ones). */
export const PEM_LABEL: Record<Exclude<Kind, 'unknown' | 'pkcs12'>, string> = {
  certificate: 'CERTIFICATE',
  csr: 'CERTIFICATE REQUEST',
  crl: 'X509 CRL',
  'public-key': 'PUBLIC KEY',
  'private-key': 'PRIVATE KEY',
  'encrypted-private-key': 'ENCRYPTED PRIVATE KEY',
  'rsa-private-key': 'RSA PRIVATE KEY',
  'rsa-public-key': 'RSA PUBLIC KEY',
  'ec-private-key': 'EC PRIVATE KEY',
  'dsa-private-key': 'DSA PRIVATE KEY',
  'ec-parameters': 'EC PARAMETERS',
  'dh-parameters': 'DH PARAMETERS',
  pkcs7: 'PKCS7',
};

const KIND_NAME: Record<Kind, string> = {
  certificate: s.certificate,
  csr: s.csr,
  crl: s.crl,
  'public-key': s.publicKey,
  'private-key': s.privateKey,
  'encrypted-private-key': s.encryptedPrivateKey,
  'rsa-private-key': s.rsaPrivateKey,
  'rsa-public-key': s.rsaPublicKey,
  'ec-private-key': s.ecPrivateKey,
  'dsa-private-key': s.dsaPrivateKey,
  'ec-parameters': s.ecParameters,
  'dh-parameters': s.dhParameters,
  pkcs7: s.pkcs7,
  pkcs12: s.pkcs12,
  unknown: s.unknown,
};

const PRIVATE: ReadonlySet<Kind> = new Set([
  'private-key',
  'encrypted-private-key',
  'rsa-private-key',
  'ec-private-key',
  'dsa-private-key',
  'pkcs12',
]);

// Names of algorithms and curves, by object identifier. These are technical names, not prose.
const KEY_ALGORITHMS: Record<string, string> = {
  '1.2.840.113549.1.1.1': 'RSA',
  '1.2.840.113549.1.1.10': 'RSA-PSS',
  '1.2.840.10045.2.1': 'EC',
  '1.2.840.10040.4.1': 'DSA',
  '1.2.840.113549.1.3.1': 'DH',
  '1.3.101.110': 'X25519',
  '1.3.101.111': 'X448',
  '1.3.101.112': code`Ed25519`,
  '1.3.101.113': code`Ed448`,
};

const CURVES: Record<string, { name: string; bits: number }> = {
  '1.2.840.10045.3.1.7': { name: 'P-256', bits: 256 },
  '1.3.132.0.34': { name: 'P-384', bits: 384 },
  '1.3.132.0.35': { name: 'P-521', bits: 521 },
  '1.3.132.0.10': { name: 'secp256k1', bits: 256 },
  '1.3.36.3.3.2.8.1.1.7': { name: 'brainpoolP256r1', bits: 256 },
  '1.3.36.3.3.2.8.1.1.11': { name: 'brainpoolP384r1', bits: 384 },
  '1.3.36.3.3.2.8.1.1.13': { name: 'brainpoolP512r1', bits: 512 },
};

const SIGNATURES: Record<string, string> = {
  '1.2.840.113549.1.1.4': 'md5WithRSAEncryption',
  '1.2.840.113549.1.1.5': 'sha1WithRSAEncryption',
  '1.2.840.113549.1.1.10': 'RSASSA-PSS',
  '1.2.840.113549.1.1.11': 'sha256WithRSAEncryption',
  '1.2.840.113549.1.1.12': 'sha384WithRSAEncryption',
  '1.2.840.113549.1.1.13': 'sha512WithRSAEncryption',
  '1.2.840.10045.4.1': 'ecdsa-with-SHA1',
  '1.2.840.10045.4.3.2': 'ecdsa-with-SHA256',
  '1.2.840.10045.4.3.3': 'ecdsa-with-SHA384',
  '1.2.840.10045.4.3.4': 'ecdsa-with-SHA512',
  '1.2.840.10040.4.3': 'dsa-with-SHA1',
  '2.16.840.1.101.3.4.3.2': 'dsa-with-SHA256',
  '1.3.101.112': code`Ed25519`,
  '1.3.101.113': code`Ed448`,
};

const ENCRYPTIONS: Record<string, string> = {
  '1.2.840.113549.1.5.13': 'PBES2',
  '1.2.840.113549.1.5.3': 'PBE-MD5-DES',
  '1.2.840.113549.1.5.10': 'PBE-SHA1-DES',
  '1.2.840.113549.1.12.1.3': 'PBE-SHA1-3DES',
  '1.2.840.113549.1.12.1.6': 'PBE-SHA1-RC2-40',
};

const OID_PKCS7_DATA = '1.2.840.113549.1.7.1';
const OID_PKCS7_PREFIX = '1.2.840.113549.1.7.';

export type Identity = {
  kind: Kind;
  keyAlgorithm?: string;
  bits?: number;
  curve?: string;
  signatureAlgorithm?: string;
  encryption?: string;
};

const isTime = (node: Node | undefined) =>
  node?.tag === TAG.utcTime || node?.tag === TAG.generalizedTime;
const isSequence = (node: Node | undefined) => node?.tag === TAG.sequence;

function algorithmName(table: Record<string, string>, oid: string | null): string | undefined {
  if (!oid) return undefined;
  return table[oid] ?? oid;
}

/** Algorithm, size and curve of the key in a SubjectPublicKeyInfo. */
function describeSpki(data: Uint8Array, spki: Node | undefined): Partial<Identity> {
  const [algorithm, key] = spki?.children ?? [];
  const oid = oidOf(data, algorithm?.children[0]);
  const name = algorithmName(KEY_ALGORITHMS, oid);
  const params = algorithm?.children[1];
  const result: Partial<Identity> = { keyAlgorithm: name };
  if (name === 'RSA' || name === 'RSA-PSS') {
    const inner = nested(data, key);
    if (inner) {
      try {
        result.bits = integerBits(inner, readDer(inner).children[0]);
      } catch {
        // A key that does not parse still has a known algorithm.
      }
    }
  } else if (name === 'EC') {
    const curve = CURVES[oidOf(data, params) ?? ''];
    if (curve) Object.assign(result, { curve: curve.name, bits: curve.bits });
  } else if (name === 'DSA' || name === 'DH') {
    result.bits = integerBits(data, params?.children[0]) || undefined;
  }
  return result;
}

/** What a PKCS #8 PrivateKeyInfo holds: the algorithm, and the size where it is inside. */
function describePkcs8(data: Uint8Array, nodes: Node[]): Partial<Identity> {
  const [, algorithm, privateKey] = nodes;
  const oid = oidOf(data, algorithm?.children[0]);
  const name = algorithmName(KEY_ALGORITHMS, oid);
  const result: Partial<Identity> = { keyAlgorithm: name };
  if (name === 'RSA' || name === 'RSA-PSS') {
    const inner = nested(data, privateKey);
    if (inner) {
      try {
        result.bits = integerBits(inner, readDer(inner).children[1]);
      } catch {
        // Keep the algorithm without a size.
      }
    }
  } else if (name === 'EC') {
    const curve = CURVES[oidOf(data, algorithm?.children[1]) ?? ''];
    if (curve) Object.assign(result, { curve: curve.name, bits: curve.bits });
  } else if (name === 'DSA' || name === 'DH') {
    result.bits = integerBits(data, algorithm?.children[1]?.children[0]) || undefined;
  }
  return result;
}

/**
 * Works out what a DER structure is from its shape alone. `hint` is the PEM
 * label the data came with, used only where two structures share a shape.
 */
export function identify(data: Uint8Array, root: Node, hint: string | null = null): Identity {
  if (root.tag === TAG.oid) {
    const curve = CURVES[oidOf(data, root) ?? ''];
    return curve
      ? { kind: 'ec-parameters', curve: curve.name, bits: curve.bits }
      : { kind: 'unknown' };
  }
  if (!isSequence(root)) return { kind: 'unknown' };
  const c = root.children;
  const [first, second, third] = c;

  // Signed structures: to-be-signed SEQUENCE, algorithm SEQUENCE, signature BIT STRING.
  if (c.length === 3 && isSequence(first) && isSequence(second) && third?.tag === TAG.bitString) {
    const signatureAlgorithm = algorithmName(SIGNATURES, oidOf(data, second?.children[0]));
    const tbs = first?.children ?? [];
    if (tbs.some(isTime)) return { kind: 'crl', signatureAlgorithm };
    const validity = tbs.findIndex(
      (node) => isSequence(node) && node.children.length === 2 && node.children.every(isTime),
    );
    if (validity >= 0) {
      return { kind: 'certificate', signatureAlgorithm, ...describeSpki(data, tbs[validity + 2]) };
    }
    if (smallInteger(data, tbs[0]) === 0 && isSequence(tbs[1]) && isSequence(tbs[2])) {
      return { kind: 'csr', signatureAlgorithm, ...describeSpki(data, tbs[2]) };
    }
  }

  if (
    c.length === 2 &&
    isSequence(first) &&
    first?.children[0]?.tag === TAG.oid &&
    second?.tag === TAG.bitString
  ) {
    return { kind: 'public-key', ...describeSpki(data, root) };
  }

  if (
    c.length === 2 &&
    isSequence(first) &&
    first?.children[0]?.tag === TAG.oid &&
    second?.tag === TAG.octetString
  ) {
    const oid = oidOf(data, first.children[0]);
    return { kind: 'encrypted-private-key', encryption: algorithmName(ENCRYPTIONS, oid) };
  }

  const version = smallInteger(data, first);
  if (
    (version === 0 || version === 1) &&
    isSequence(second) &&
    second?.children[0]?.tag === TAG.oid &&
    third?.tag === TAG.octetString
  ) {
    return { kind: 'private-key', ...describePkcs8(data, c) };
  }

  if (version === 1 && second?.tag === TAG.octetString && c.length <= 4) {
    const parameters = c.find((node) => node.tag === TAG.context0);
    const curve = CURVES[oidOf(data, parameters?.children[0]) ?? ''];
    return {
      kind: 'ec-private-key',
      keyAlgorithm: 'EC',
      ...(curve ? { curve: curve.name, bits: curve.bits } : {}),
    };
  }

  const allIntegers = c.length > 0 && c.every((node) => node.tag === TAG.integer);
  if (allIntegers && version === 0 && c.length === 9) {
    return { kind: 'rsa-private-key', keyAlgorithm: 'RSA', bits: integerBits(data, second) };
  }
  if (allIntegers && version === 0 && c.length === 6) {
    return { kind: 'dsa-private-key', keyAlgorithm: 'DSA', bits: integerBits(data, second) };
  }
  if (allIntegers && (c.length === 2 || c.length === 3)) {
    // DH parameters and an RSA public key are both a pair of integers; the
    // label settles it, and otherwise a tiny second number is a DH generator.
    const generator = smallInteger(data, second);
    const dh =
      hint === PEM_LABEL['dh-parameters'] ||
      (hint !== PEM_LABEL['rsa-public-key'] &&
        (c.length === 3 || generator === 2 || generator === 5));
    return dh
      ? { kind: 'dh-parameters', keyAlgorithm: 'DH', bits: integerBits(data, first) }
      : { kind: 'rsa-public-key', keyAlgorithm: 'RSA', bits: integerBits(data, first) };
  }

  const contentType = oidOf(data, first);
  if (contentType?.startsWith(OID_PKCS7_PREFIX)) return { kind: 'pkcs7' };
  if (version === 3 && isSequence(second) && oidOf(data, second?.children[0]) === OID_PKCS7_DATA) {
    return { kind: 'pkcs12' };
  }
  return { kind: 'unknown' };
}

export type Block = { label: string | null; der: Uint8Array };

const BEGIN_HEAD = /^-----BEGIN ([A-Z0-9 #/_-]{1,64})-----/;
const END_HEAD = /^-----END ([A-Z0-9 #/_-]{1,64})-----/;
const HEAD_SPAN = 80;

/**
 * Each PEM block as [label, body, END label], pairing a BEGIN line with the
 * first well-formed END line after it. Found with indexOf rather than one
 * lazy regular expression, which went quadratic on many BEGIN lines without
 * an END.
 */
function* pemBlocks(text: string): Generator<[string, string, string]> {
  let cursor = 0;
  for (;;) {
    const begin = text.indexOf('-----BEGIN ', cursor);
    if (begin === -1) return;
    const head = BEGIN_HEAD.exec(text.slice(begin, begin + HEAD_SPAN));
    if (!head) {
      cursor = begin + 1;
      continue;
    }
    const bodyStart = begin + head[0].length;
    let search = bodyStart;
    for (;;) {
      const end = text.indexOf('-----END ', search);
      if (end === -1) return;
      const tail = END_HEAD.exec(text.slice(end, end + HEAD_SPAN));
      if (tail) {
        yield [head[1] ?? '', text.slice(bodyStart, end), tail[1] ?? ''];
        cursor = end + tail[0].length;
        break;
      }
      search = end + 1;
    }
  }
}

const BEGIN_LINE = /-----BEGIN ([^-\n]{1,64})-----/;
const HEX_ONLY = /^(?:[0-9a-fA-F]{2}[\s:]*)+$/;

function hexToBytes(text: string): Uint8Array {
  const digits = text.replace(/[\s:]/g, '');
  const out = new Uint8Array(digits.length / 2);
  for (let index = 0; index < out.length; index += 1) {
    out[index] = parseInt(digits.slice(index * 2, index * 2 + 2), 16);
  }
  return out;
}

/**
 * Finds the data in pasted text: one or more PEM blocks, or a single run of
 * Base64 or hexadecimal DER. Hexadecimal is recognised only when it starts
 * with 30 (a SEQUENCE), since short hex is also valid Base64.
 */
export function readInput(text: string): Block[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.includes('-----BEGIN ')) {
    const blocks: Block[] = [];
    let index = 0;
    for (const [label, body, endLabel] of pemBlocks(trimmed)) {
      index += 1;
      if (label !== endLabel) throw new ToolError(s.unclosed(label));
      const lines = body.split(/\r?\n/).map((line) => line.trim());
      if (lines.some((line) => /^Proc-Type:\s*4,\s*ENCRYPTED/i.test(line))) {
        throw new ToolError(s.legacyEncrypted);
      }
      // RFC 1421 headers ("Name: value") may come before the Base64.
      const data = lines.filter((line) => line && !/^[A-Za-z-]+:/.test(line)).join('');
      try {
        blocks.push({ label, der: base64ToBytes(data) });
      } catch {
        throw new ToolError(s.badBase64(index));
      }
    }
    if (blocks.length === 0) {
      const begin = BEGIN_LINE.exec(trimmed);
      throw new ToolError(s.unclosed(begin?.[1] ?? ''));
    }
    return blocks;
  }
  if (/^30/.test(trimmed) && HEX_ONLY.test(trimmed))
    return [{ label: null, der: hexToBytes(trimmed) }];
  try {
    return [{ label: null, der: base64ToBytes(trimmed) }];
  } catch {
    throw new ToolError(s.notPem);
  }
}

/**
 * Turns an opened file into text for the input: PEM files as they are, DER as
 * Base64, so everything after this works on text.
 */
export function inputFromBytes(bytes: Uint8Array): string {
  if (bytes[0] === 0x30 || bytes[0] === 0x06) {
    try {
      const root = readDer(bytes);
      if (root.end === bytes.length) return bytesToBase64(bytes);
    } catch {
      // Not DER after all; try it as text.
    }
  }
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  if (text.includes('-----BEGIN ')) return text;
  const compact = text.trim();
  if (compact && /^[A-Za-z0-9+/=\s]+$/.test(compact)) return compact;
  throw new ToolError(s.unreadableFile);
}

/** PEM text: the label, the Base64 wrapped at 64 characters, the END line. */
export function toPem(der: Uint8Array, label: string): string {
  const base64 = bytesToBase64(der);
  const lines = base64.match(/.{1,64}/g) ?? [];
  return [`-----BEGIN ${label}-----`, ...lines, `-----END ${label}-----`, ''].join('\n');
}

export type Converted = {
  index: number;
  identity: Identity;
  kindName: string;
  pemLabel: string | null;
  pem: string | null;
  base64: string;
  der: Uint8Array;
  readout: Readout;
};

export const LABEL_CHOICES = {
  auto: '',
  certificate: PEM_LABEL.certificate,
  csr: PEM_LABEL.csr,
  crl: PEM_LABEL.crl,
  'public-key': PEM_LABEL['public-key'],
  'private-key': PEM_LABEL['private-key'],
  'encrypted-private-key': PEM_LABEL['encrypted-private-key'],
  'rsa-private-key': PEM_LABEL['rsa-private-key'],
  'rsa-public-key': PEM_LABEL['rsa-public-key'],
  'ec-private-key': PEM_LABEL['ec-private-key'],
  pkcs7: PEM_LABEL.pkcs7,
} as const;

function convertBlock(block: Block, index: number, options: Options): Converted {
  let root: Node;
  try {
    root = readDer(block.der);
  } catch (error) {
    if (error instanceof DerError && error.reason === 'deep') throw new ToolError(s.tooDeep);
    throw new ToolError(s.notDer(index));
  }
  if (root.end !== block.der.length) {
    throw new ToolError(s.trailing(index, block.der.length - root.end));
  }

  const identity = identify(block.der, root, block.label);
  const kindName = KIND_NAME[identity.kind];
  const natural =
    identity.kind === 'unknown' || identity.kind === 'pkcs12' ? null : PEM_LABEL[identity.kind];
  const chosen = LABEL_CHOICES[options.label] || null;
  const pemLabel = chosen ?? natural ?? block.label;
  const pem = pemLabel ? toPem(block.der, pemLabel) : null;
  const base64 = bytesToBase64(block.der);

  const rows: ReadoutRow[] = [{ label: s.kind, value: kindName }];
  if (identity.keyAlgorithm) rows.push({ label: s.keyAlgorithm, value: identity.keyAlgorithm });
  if (identity.bits) rows.push({ label: s.keySize, value: s.bits(identity.bits) });
  if (identity.curve) rows.push({ label: s.curve, value: identity.curve, mono: true });
  if (identity.signatureAlgorithm) {
    rows.push({ label: s.signatureAlgorithm, value: identity.signatureAlgorithm, mono: true });
  }
  if (identity.encryption)
    rows.push({ label: s.encryption, value: identity.encryption, mono: true });
  if (pemLabel) rows.push({ label: s.label, value: pemLabel, mono: true });
  rows.push({ label: s.derSize, value: s.bytes(block.der.length) });

  const sections: ReadoutSection[] = [{ kind: 'rows', rows }];
  if (PRIVATE.has(identity.kind))
    sections.push({ kind: 'note', tone: 'warn', text: s.privateWarning });
  if (identity.kind === 'pkcs12') sections.push({ kind: 'note', tone: 'info', text: s.pkcs12Note });
  if (identity.kind === 'unknown')
    sections.push({ kind: 'note', tone: 'info', text: s.unknownNote });
  if (block.label && natural && block.label !== natural && !chosen) {
    sections.push({ kind: 'note', tone: 'warn', text: s.labelMismatch(block.label, natural) });
  }
  if (pem) sections.push({ kind: 'code', title: s.pem, text: pem });
  else sections.push({ kind: 'note', tone: 'warn', text: s.needLabel });
  sections.push({ kind: 'code', title: s.base64, text: base64, wrap: true });

  return {
    index,
    identity,
    kindName,
    pemLabel,
    pem,
    base64,
    der: block.der,
    readout: { sections },
  };
}

export type Conversion = { blocks: Converted[]; total: number };

export function convert(text: string, options: Options): Conversion {
  const blocks = readInput(text);
  if (blocks.length === 0) return { blocks: [], total: 0 };
  return {
    blocks: blocks
      .slice(0, MAX_BLOCKS)
      .map((block, index) => convertBlock(block, index + 1, options)),
    total: blocks.length,
  };
}

/** A file name for one block's download: the input's base name, or one from the kind. */
export function downloadName(
  base: string | null,
  converted: Converted,
  count: number,
  extension: 'pem' | 'der',
): string {
  const stem = base || (converted.identity.kind === 'unknown' ? 'data' : converted.identity.kind);
  const numbered = count > 1 ? `${stem}-${converted.index}` : stem;
  return `${numbered}.${extension}`;
}
