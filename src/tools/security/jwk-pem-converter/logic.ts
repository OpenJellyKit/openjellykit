import { base64ToBytes, bytesToBase64 } from '@/engines/base64';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import {
  bitString,
  children,
  derNull,
  expectTag,
  octetString,
  oid,
  readBitString,
  readOid,
  readOne,
  readSmall,
  readUnsigned,
  sequence,
  small,
  TAG,
  tlv,
  unsigned,
  type Element,
} from './der';
import type { Options } from './options';
import { s } from './strings';

export type RsaKey = {
  kty: 'RSA';
  n: Uint8Array;
  e: Uint8Array;
  d?: Uint8Array;
  p?: Uint8Array;
  q?: Uint8Array;
  dp?: Uint8Array;
  dq?: Uint8Array;
  qi?: Uint8Array;
};
export type EcKey = { kty: 'EC'; crv: string; x: Uint8Array; y: Uint8Array; d?: Uint8Array };
export type OkpKey = { kty: 'OKP'; crv: string; x?: Uint8Array; d?: Uint8Array };
export type Key = RsaKey | EcKey | OkpKey;

const OID_RSA = '1.2.840.113549.1.1.1';
const OID_EC = '1.2.840.10045.2.1';

/** Elliptic curves for EC keys: JWK name, curve OID, coordinate size in bytes. */
const EC_CURVES = [
  { crv: 'P-256', oid: '1.2.840.10045.3.1.7', size: 32 },
  { crv: 'P-384', oid: '1.3.132.0.34', size: 48 },
  { crv: 'P-521', oid: '1.3.132.0.35', size: 66 },
  { crv: 'secp256k1', oid: '1.3.132.0.10', size: 32 },
] as const;

/** Curves for OKP keys (RFC 8037), where the OID names the algorithm itself. */
const OKP_CURVES = [
  { crv: code`Ed25519`, oid: '1.3.101.112', size: 32 },
  { crv: 'X25519', oid: '1.3.101.110', size: 32 },
  { crv: code`Ed448`, oid: '1.3.101.113', size: 57 },
  { crv: 'X448', oid: '1.3.101.111', size: 56 },
] as const;

const b64url = (bytes: Uint8Array) => bytesToBase64(bytes, true);

// ---------------------------------------------------------------------------
// JWK in

function member(jwk: Record<string, unknown>, name: string, required: true): Uint8Array;
function member(
  jwk: Record<string, unknown>,
  name: string,
  required: false,
): Uint8Array | undefined;
function member(
  jwk: Record<string, unknown>,
  name: string,
  required: boolean,
): Uint8Array | undefined {
  const value = Object.hasOwn(jwk, name) ? jwk[name] : undefined;
  if (value === undefined) {
    if (required) throw new ToolError(s.missingMember(name));
    return undefined;
  }
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new ToolError(s.badMember(name));
  }
  return base64ToBytes(value);
}

/** A fixed-size coordinate: shorter values are padded, as some libraries trim them. */
function fixed(bytes: Uint8Array | undefined, size: number, name: string): Uint8Array | undefined {
  if (bytes === undefined) return undefined;
  if (bytes.length > size) throw new ToolError(s.wrongSize(name));
  const out = new Uint8Array(size);
  out.set(bytes, size - bytes.length);
  return out;
}

export function keyFromJwk(value: unknown): Key {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ToolError(s.notAJwk);
  }
  const jwk = value as Record<string, unknown>;
  const kty = Object.hasOwn(jwk, 'kty') ? jwk.kty : undefined;
  if (kty === 'RSA') {
    const key: RsaKey = { kty, n: member(jwk, 'n', true), e: member(jwk, 'e', true) };
    for (const name of ['d', 'p', 'q', 'dp', 'dq', 'qi'] as const) {
      const part = member(jwk, name, false);
      if (part) key[name] = part;
    }
    return key;
  }
  const crv = Object.hasOwn(jwk, 'crv') ? jwk.crv : undefined;
  if (kty === 'EC') {
    const curve = EC_CURVES.find((c) => c.crv === crv);
    if (!curve) throw new ToolError(s.unknownCurve(String(crv)));
    const x = fixed(member(jwk, 'x', true), curve.size, 'x');
    const y = fixed(member(jwk, 'y', true), curve.size, 'y');
    const d = fixed(member(jwk, 'd', false), curve.size, 'd');
    if (!x || !y) throw new ToolError(s.notAJwk);
    return d ? { kty, crv: curve.crv, x, y, d } : { kty, crv: curve.crv, x, y };
  }
  if (kty === 'OKP') {
    const curve = OKP_CURVES.find((c) => c.crv === crv);
    if (!curve) throw new ToolError(s.unknownCurve(String(crv)));
    const x = member(jwk, 'x', true);
    const d = member(jwk, 'd', false);
    if (x.length !== curve.size || (d && d.length !== curve.size)) {
      throw new ToolError(s.wrongSize(d && d.length !== curve.size ? 'd' : 'x'));
    }
    return d ? { kty, crv: curve.crv, x, d } : { kty, crv: curve.crv, x };
  }
  if (kty === 'oct') throw new ToolError(s.symmetric);
  if (typeof kty !== 'string') throw new ToolError(s.notAJwk);
  throw new ToolError(s.unknownKty(kty));
}

/** Every key in a JWK or a JWK Set. */
export function keysFromJson(text: string): Key[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ToolError(s.badJson);
  }
  if (typeof value === 'object' && value !== null && Object.hasOwn(value, 'keys')) {
    const keys = (value as { keys: unknown }).keys;
    if (!Array.isArray(keys) || keys.length === 0) throw new ToolError(s.emptySet);
    return keys.map(keyFromJwk);
  }
  return [keyFromJwk(value)];
}

// ---------------------------------------------------------------------------
// PEM out

function ecPoint(key: EcKey): Uint8Array {
  const point = new Uint8Array(1 + key.x.length + key.y.length);
  point[0] = 4;
  point.set(key.x, 1);
  point.set(key.y, 1 + key.x.length);
  return point;
}

function curveOid(key: EcKey | OkpKey): string {
  const curve = [...EC_CURVES, ...OKP_CURVES].find((c) => c.crv === key.crv);
  if (!curve) throw new ToolError(s.unknownCurve(key.crv));
  return curve.oid;
}

function rsaPublic(key: RsaKey): Uint8Array {
  return sequence(unsigned(key.n), unsigned(key.e));
}

function rsaPrivate(key: RsaKey): Uint8Array {
  const { d, p, q, dp, dq, qi } = key;
  if (!d || !p || !q || !dp || !dq || !qi) throw new ToolError(s.rsaNeedsPrimes);
  return sequence(small(0), ...[key.n, key.e, d, p, q, dp, dq, qi].map((part) => unsigned(part)));
}

export function spki(key: Key): Uint8Array {
  if (key.kty === 'RSA')
    return sequence(sequence(oid(OID_RSA), derNull()), bitString(rsaPublic(key)));
  if (key.kty === 'EC') {
    return sequence(sequence(oid(OID_EC), oid(curveOid(key))), bitString(ecPoint(key)));
  }
  if (!key.x) throw new ToolError(s.noPublicPart);
  return sequence(sequence(oid(curveOid(key))), bitString(key.x));
}

function sec1(key: EcKey, withCurve: boolean): Uint8Array {
  if (!key.d) throw new ToolError(s.noPrivatePart);
  return sequence(
    small(1),
    octetString(key.d),
    ...(withCurve ? [tlv(TAG.context0, oid(curveOid(key)))] : []),
    tlv(TAG.context1, bitString(ecPoint(key))),
  );
}

export function pkcs8(key: Key): Uint8Array {
  if (key.kty === 'RSA') {
    return sequence(small(0), sequence(oid(OID_RSA), derNull()), octetString(rsaPrivate(key)));
  }
  if (key.kty === 'EC') {
    return sequence(
      small(0),
      sequence(oid(OID_EC), oid(curveOid(key))),
      octetString(sec1(key, false)),
    );
  }
  if (!key.d) throw new ToolError(s.noPrivatePart);
  return sequence(small(0), sequence(oid(curveOid(key))), octetString(octetString(key.d)));
}

export function armor(label: string, der: Uint8Array): string {
  const body = bytesToBase64(der).match(/.{1,64}/g) ?? [];
  return [code`-----BEGIN ${label}-----`, ...body, code`-----END ${label}-----`].join('\n');
}

export function isPrivate(key: Key): boolean {
  return key.d !== undefined;
}

export type PemStyle = Options['style'];

/** One key as PEM, in the chosen style. */
export function keyToPem(key: Key, style: PemStyle, publicOnly: boolean): string {
  const traditional = style === 'traditional';
  if (publicOnly || !isPrivate(key)) {
    if (key.kty === 'RSA' && traditional) return armor('RSA PUBLIC KEY', rsaPublic(key));
    return armor('PUBLIC KEY', spki(key));
  }
  if (traditional && key.kty === 'RSA') return armor('RSA PRIVATE KEY', rsaPrivate(key));
  if (traditional && key.kty === 'EC') return armor('EC PRIVATE KEY', sec1(key, true));
  return armor('PRIVATE KEY', pkcs8(key));
}

// ---------------------------------------------------------------------------
// PEM in

export type PemBlock = { label: string; der: Uint8Array; encrypted: boolean };

/** Most PEM blocks converted from one input. */
export const MAX_BLOCKS = 100;

const BEGIN_PREFIX = '-----BEGIN ';
const END_PREFIX = '-----END ';
const BEGIN_HEAD = /^-----BEGIN ([A-Z0-9 ]{1,64})-----/;
const HEAD_SPAN = 84;

export function readPemBlocks(text: string): PemBlock[] {
  const blocks: PemBlock[] = [];
  let cursor = 0;
  for (;;) {
    const begin = text.indexOf(BEGIN_PREFIX, cursor);
    if (begin === -1) break;
    const head = BEGIN_HEAD.exec(text.slice(begin, begin + HEAD_SPAN));
    if (!head) {
      cursor = begin + BEGIN_PREFIX.length;
      continue;
    }
    const label = head[1] ?? '';
    const bodyStart = begin + head[0].length;
    const nextBegin = text.indexOf(BEGIN_PREFIX, bodyStart);
    const limit = nextBegin === -1 ? text.length : nextBegin;
    const segment = text.slice(bodyStart, limit);
    const endMarker = `${END_PREFIX}${label}-----`;
    const relEnd = segment.indexOf(endMarker);
    if (relEnd === -1) {
      if (nextBegin === -1) break;
      cursor = nextBegin;
      continue;
    }
    if (blocks.length >= MAX_BLOCKS) throw new ToolError(s.tooManyBlocks(MAX_BLOCKS));
    let body = segment.slice(0, relEnd);
    // Old OpenSSL files carry "Name: value" headers before the Base64.
    const encrypted = /Proc-Type:\s*4,\s*ENCRYPTED/i.test(body);
    if (/^[^\S\n]*[A-Za-z-]+:/m.test(body))
      body = body
        .split(/\r?\n\s*\r?\n/)
        .slice(1)
        .join('');
    let der: Uint8Array;
    try {
      der = base64ToBytes(body);
    } catch {
      throw new ToolError(s.badPemBody(label));
    }
    blocks.push({ label, der, encrypted });
    cursor = bodyStart + relEnd + endMarker.length;
  }
  if (blocks.length === 0) throw new ToolError(s.noPem);
  return blocks;
}

function fromPoint(point: Uint8Array, crv: string): { x: Uint8Array; y: Uint8Array } {
  const curve = EC_CURVES.find((c) => c.crv === crv);
  if (!curve) throw new ToolError(s.unknownCurve(crv));
  if (point[0] === 2 || point[0] === 3) throw new ToolError(s.compressedPoint);
  if (point[0] !== 4 || point.length !== 1 + 2 * curve.size) throw new ToolError(s.badDer);
  return { x: point.slice(1, 1 + curve.size), y: point.slice(1 + curve.size) };
}

function ecCurveFromOid(dotted: string): string {
  const curve = EC_CURVES.find((c) => c.oid === dotted);
  if (!curve) throw new ToolError(s.unsupportedAlgorithm(dotted));
  return curve.crv;
}

function rsaFromPublic(der: Element): RsaKey {
  const [n, e] = children(expectTag(der, TAG.sequence));
  return { kty: 'RSA', n: readUnsigned(n), e: readUnsigned(e) };
}

function rsaFromPrivate(der: Element): RsaKey {
  const parts = children(expectTag(der, TAG.sequence));
  if (parts.length < 9 || readSmall(parts[0]) > 1) throw new ToolError(s.badDer);
  const [n, e, d, p, q, dp, dq, qi] = parts.slice(1, 9).map(readUnsigned);
  if (!n || !e || !d || !p || !q || !dp || !dq || !qi) throw new ToolError(s.badDer);
  return { kty: 'RSA', n, e, d, p, q, dp, dq, qi };
}

/** An EC private key; `crv` comes from the outer PKCS #8 wrapper when there is one. */
function ecFromSec1(
  der: Element,
  outerCrv?: string,
): { crv: string; d: Uint8Array; point?: Uint8Array } {
  const parts = children(expectTag(der, TAG.sequence));
  if (readSmall(parts[0]) !== 1) throw new ToolError(s.badDer);
  const d = expectTag(parts[1], TAG.octetString).content;
  let crv = outerCrv;
  let point: Uint8Array | undefined;
  for (const part of parts.slice(2)) {
    if (part.tag === TAG.context0) crv = ecCurveFromOid(readOid(children(part)[0]));
    if (part.tag === TAG.context1) point = readBitString(children(part)[0]);
  }
  if (!crv) throw new ToolError(s.badDer);
  const size = EC_CURVES.find((c) => c.crv === crv)?.size ?? d.length;
  return { crv, d: fixed(d, size, 'd') ?? d, point };
}

function okpCurve(dotted: string) {
  return OKP_CURVES.find((c) => c.oid === dotted);
}

export function keyFromSpki(der: Element): Key {
  const [algorithm, publicKey] = children(expectTag(der, TAG.sequence));
  const [algorithmOid, parameters] = children(expectTag(algorithm, TAG.sequence));
  const dotted = readOid(algorithmOid);
  const bits = readBitString(publicKey);
  if (dotted === OID_RSA) return rsaFromPublic(readOne(bits));
  if (dotted === OID_EC) {
    const crv = ecCurveFromOid(readOid(parameters));
    return { kty: 'EC', crv, ...fromPoint(bits, crv) };
  }
  const okp = okpCurve(dotted);
  if (!okp) throw new ToolError(s.unsupportedAlgorithm(dotted));
  if (bits.length !== okp.size) throw new ToolError(s.badDer);
  return { kty: 'OKP', crv: okp.crv, x: bits.slice() };
}

export function keyFromPkcs8(der: Element): Key {
  const parts = children(expectTag(der, TAG.sequence));
  const [version, algorithm, privateKey] = parts;
  if (readSmall(version) > 1) throw new ToolError(s.badDer);
  const [algorithmOid, parameters] = children(expectTag(algorithm, TAG.sequence));
  const dotted = readOid(algorithmOid);
  const inner = expectTag(privateKey, TAG.octetString).content;
  if (dotted === OID_RSA) return rsaFromPrivate(readOne(inner));
  if (dotted === OID_EC) {
    const outer = ecCurveFromOid(readOid(parameters));
    const { crv, d, point } = ecFromSec1(readOne(inner), outer);
    if (!point) return { kty: 'EC', crv, d, x: new Uint8Array(0), y: new Uint8Array(0) };
    return { kty: 'EC', crv, d, ...fromPoint(point, crv) };
  }
  const okp = okpCurve(dotted);
  if (!okp) throw new ToolError(s.unsupportedAlgorithm(dotted));
  const d = expectTag(readOne(inner), TAG.octetString).content.slice();
  if (d.length !== okp.size) throw new ToolError(s.badDer);
  // Version 2 (RFC 8410) may carry the public key as [1].
  const publicPart = parts.slice(3).find((part) => part.tag === 0x81);
  const x = publicPart ? publicPart.content.slice(1) : undefined;
  return x && x.length === okp.size
    ? { kty: 'OKP', crv: okp.crv, d, x }
    : { kty: 'OKP', crv: okp.crv, d };
}

/** The public key inside an X.509 certificate. */
export function keyFromCertificate(der: Element): Key {
  const [tbs] = children(expectTag(der, TAG.sequence));
  const fields = children(expectTag(tbs, TAG.sequence));
  // tbsCertificate: [0] version (optional), serial, signature, issuer, validity, subject, key…
  const offset = fields[0]?.tag === TAG.context0 ? 1 : 0;
  return keyFromSpki(expectTag(fields[offset + 5], TAG.sequence));
}

/** A key whose public half is missing (x is empty) still needs it for a JWK. */
export function needsPublicPart(key: Key): boolean {
  return key.kty !== 'RSA' && (key.x === undefined || key.x.length === 0);
}

export function keyFromBlock(block: PemBlock): Key | null {
  if (block.encrypted || block.label === 'ENCRYPTED PRIVATE KEY') throw new ToolError(s.encrypted);
  const der = readOne(block.der);
  switch (block.label) {
    case 'PUBLIC KEY':
      return keyFromSpki(der);
    case 'PRIVATE KEY':
      return keyFromPkcs8(der);
    case 'RSA PUBLIC KEY':
      return rsaFromPublic(der);
    case 'RSA PRIVATE KEY':
      return rsaFromPrivate(der);
    case 'EC PRIVATE KEY': {
      const { crv, d, point } = ecFromSec1(der);
      if (!point) return { kty: 'EC', crv, d, x: new Uint8Array(0), y: new Uint8Array(0) };
      return { kty: 'EC', crv, d, ...fromPoint(point, crv) };
    }
    case 'CERTIFICATE':
      return keyFromCertificate(der);
    // openssl ecparam -genkey writes the curve before the key; the key names it too.
    case 'EC PARAMETERS':
      return null;
    default:
      throw new ToolError(s.unsupportedLabel(block.label));
  }
}

// ---------------------------------------------------------------------------
// JWK out

const WEBCRYPTO_ALGORITHMS: Record<
  string,
  { algorithm: EcKeyImportParams | Algorithm; usage: KeyUsage }
> = {
  'P-256': {
    algorithm: { name: 'ECDSA', namedCurve: 'P-256' } as EcKeyImportParams,
    usage: 'sign',
  },
  'P-384': {
    algorithm: { name: 'ECDSA', namedCurve: 'P-384' } as EcKeyImportParams,
    usage: 'sign',
  },
  'P-521': {
    algorithm: { name: 'ECDSA', namedCurve: 'P-521' } as EcKeyImportParams,
    usage: 'sign',
  },
  Ed25519: { algorithm: { name: 'Ed25519' }, usage: 'sign' },
  X25519: { algorithm: { name: 'X25519' }, usage: 'deriveBits' },
};

/**
 * Fills in the public half of an EC or OKP private key stored without it, by
 * letting the browser's Web Crypto compute it. Some curves and some browsers
 * cannot; the error says so.
 */
export async function completePublicPart(key: Key): Promise<Key> {
  if (!needsPublicPart(key) || key.kty === 'RSA') return key;
  const known = Object.hasOwn(WEBCRYPTO_ALGORITHMS, key.crv)
    ? WEBCRYPTO_ALGORITHMS[key.crv]
    : undefined;
  const subtle = globalThis.crypto?.subtle;
  if (!known) throw new ToolError(s.cannotDeriveCurve(key.crv));
  if (!subtle) throw new ToolError(s.cannotDerive(key.crv));
  const der =
    key.kty === 'EC'
      ? sequence(
          small(0),
          sequence(oid(OID_EC), oid(curveOid(key))),
          octetString(sequence(small(1), octetString(key.d ?? new Uint8Array(0)))),
        )
      : pkcs8(key);
  let exported: JsonWebKey;
  try {
    const imported = await subtle.importKey('pkcs8', der.slice().buffer, known.algorithm, true, [
      known.usage,
    ]);
    exported = await subtle.exportKey('jwk', imported);
  } catch {
    throw new ToolError(s.cannotDerive(key.crv));
  }
  if (!exported.x) throw new ToolError(s.cannotDerive(key.crv));
  const x = base64ToBytes(exported.x);
  if (key.kty === 'EC') {
    if (!exported.y) throw new ToolError(s.cannotDerive(key.crv));
    return { ...key, x, y: base64ToBytes(exported.y) };
  }
  return { ...key, x };
}

/** The members of a JWK, in the conventional order. */
export function jwkMembers(key: Key, publicOnly: boolean): Record<string, string> {
  const withPrivate = !publicOnly && isPrivate(key);
  if (key.kty === 'RSA') {
    const out: Record<string, string> = { kty: 'RSA', n: b64url(key.n), e: b64url(key.e) };
    if (withPrivate) {
      for (const name of ['d', 'p', 'q', 'dp', 'dq', 'qi'] as const) {
        const part = key[name];
        if (part) out[name] = b64url(part);
      }
    }
    return out;
  }
  if (key.kty === 'EC') {
    const out: Record<string, string> = {
      kty: 'EC',
      crv: key.crv,
      x: b64url(key.x),
      y: b64url(key.y),
    };
    if (withPrivate && key.d) out.d = b64url(key.d);
    return out;
  }
  const out: Record<string, string> = {
    kty: 'OKP',
    crv: key.crv,
    x: b64url(key.x ?? new Uint8Array(0)),
  };
  if (withPrivate && key.d) out.d = b64url(key.d);
  return out;
}

/** The RFC 7638 thumbprint: SHA-256 of the required public members, sorted, as Base64url. */
export async function thumbprint(key: Key): Promise<string> {
  const members = jwkMembers(key, true);
  const required =
    key.kty === 'RSA'
      ? ['e', 'kty', 'n']
      : key.kty === 'EC'
        ? ['crv', 'kty', 'x', 'y']
        : ['crv', 'kty', 'x'];
  const canonical = `{${required.map((name) => `${JSON.stringify(name)}:${JSON.stringify(members[name])}`).join(',')}}`;
  const bytes = new TextEncoder().encode(canonical);
  const subtle = globalThis.crypto?.subtle;
  const digest = subtle
    ? new Uint8Array(await subtle.digest('SHA-256', bytes))
    : (await import('@noble/hashes/sha2.js')).sha256(bytes);
  return b64url(digest);
}

// ---------------------------------------------------------------------------
// The tool

export type Direction = 'jwk-to-pem' | 'pem-to-jwk';

export function detectDirection(text: string): Direction {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) return 'jwk-to-pem';
  if (trimmed.includes('-----BEGIN ')) return 'pem-to-jwk';
  throw new ToolError(s.unrecognised);
}

export type Converted = { output: string; direction: Direction; count: number; private: boolean };

export async function convert(text: string, options: Options): Promise<Converted> {
  const direction = detectDirection(text);
  if (direction === 'jwk-to-pem') {
    const keys = keysFromJson(text);
    const output = keys.map((key) => keyToPem(key, options.style, options.publicOnly)).join('\n\n');
    return {
      output: `${output}\n`,
      direction,
      count: keys.length,
      private: !options.publicOnly && keys.some(isPrivate),
    };
  }
  const keys: Key[] = [];
  for (const block of readPemBlocks(text)) {
    const key = keyFromBlock(block);
    if (key) keys.push(await completePublicPart(key));
  }
  if (keys.length === 0) throw new ToolError(s.noPem);
  const jwks: Record<string, string>[] = [];
  for (const key of keys) {
    const members = jwkMembers(key, options.publicOnly);
    jwks.push(options.kid ? { ...members, kid: await thumbprint(key) } : members);
  }
  const value = jwks.length === 1 ? jwks[0] : { keys: jwks };
  return {
    output: `${JSON.stringify(value, null, 2)}\n`,
    direction,
    count: keys.length,
    private: !options.publicOnly && keys.some(isPrivate),
  };
}
