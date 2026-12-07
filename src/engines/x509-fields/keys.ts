import type { AlgorithmIdentifier, PublicKeyInfo } from 'pkijs';
import type { BitString } from 'asn1js';
import { ToolError } from '@/lib/errors';
import { loadPki } from './load';
import { oidLabel } from './oids';
import { s } from './strings';

/** What a public key is: its family, and its size or curve where those apply. */
export type KeyDescription = {
  kind: 'rsa' | 'rsa-pss' | 'ec' | 'ed25519' | 'ed448' | 'x25519' | 'x448' | 'dsa' | 'other';
  /** The key's algorithm OID. */
  oid: string;
  /** Modulus length for RSA, the curve's size for EC and the Edwards/Montgomery keys. */
  bits?: number;
  /** The curve's short name (P-256…) or its dotted OID when unknown. */
  curve?: string;
};

const KIND_BY_OID: Readonly<Record<string, KeyDescription['kind']>> = {
  '1.2.840.113549.1.1.1': 'rsa',
  '1.2.840.113549.1.1.10': 'rsa-pss',
  '1.2.840.10045.2.1': 'ec',
  '1.3.101.112': 'ed25519',
  '1.3.101.113': 'ed448',
  '1.3.101.110': 'x25519',
  '1.3.101.111': 'x448',
  '1.2.840.10040.4.1': 'dsa',
};

const FIXED_BITS: Partial<Record<KeyDescription['kind'], number>> = {
  ed25519: 256,
  ed448: 456,
  x25519: 256,
  x448: 448,
};

const CURVE_BITS: Readonly<Record<string, number>> = {
  'P-256': 256,
  'P-384': 384,
  'P-521': 521,
  secp256k1: 256,
  brainpoolP256r1: 256,
  brainpoolP384r1: 384,
  brainpoolP512r1: 512,
};

function bitLength(bytes: Uint8Array): number {
  let start = 0;
  while (start < bytes.length - 1 && bytes[start] === 0) start += 1;
  const first = bytes[start] ?? 0;
  return first === 0 ? 0 : (bytes.length - start - 1) * 8 + (32 - Math.clz32(first));
}

/** Describes a SubjectPublicKeyInfo: RSA size, EC curve, or the Edwards/Montgomery key type. */
export async function describePublicKey(spki: PublicKeyInfo): Promise<KeyDescription> {
  const oid = spki.algorithm.algorithmId;
  const kind = KIND_BY_OID[oid] ?? 'other';
  const keyBytes = spki.subjectPublicKey.valueBlock.valueHexView;
  if (kind === 'rsa' || kind === 'rsa-pss') {
    const { pkijs } = await loadPki();
    try {
      const rsa = pkijs.RSAPublicKey.fromBER(Uint8Array.from(keyBytes));
      return { kind, oid, bits: bitLength(rsa.modulus.valueBlock.valueHexView) };
    } catch {
      return { kind, oid };
    }
  }
  if (kind === 'ec') {
    const { asn1js } = await loadPki();
    const params: unknown = spki.algorithm.algorithmParams;
    // A named curve is an OID; explicit parameters (a SEQUENCE) name no curve.
    const curveOid =
      params instanceof asn1js.ObjectIdentifier ? params.valueBlock.toString() : undefined;
    const curve = curveOid ? oidLabel(curveOid) : undefined;
    const known = curve ? CURVE_BITS[curve] : undefined;
    // An uncompressed point is 04 || x || y, each coordinate the curve's size.
    const fromPoint = keyBytes[0] === 4 ? ((keyBytes.length - 1) / 2) * 8 : undefined;
    const bits = known ?? fromPoint;
    return { kind, oid, ...(curve ? { curve } : {}), ...(bits ? { bits } : {}) };
  }
  const bits = FIXED_BITS[kind];
  return bits ? { kind, oid, bits } : { kind, oid };
}

const RSA_SIGNATURES: Readonly<Record<string, string>> = {
  'SHA-256': '1.2.840.113549.1.1.11',
  'SHA-384': '1.2.840.113549.1.1.12',
  'SHA-512': '1.2.840.113549.1.1.13',
};
const ECDSA_BY_CURVE: Readonly<Record<string, { hash: string; oid: string }>> = {
  'P-256': { hash: 'SHA-256', oid: '1.2.840.10045.4.3.2' },
  'P-384': { hash: 'SHA-384', oid: '1.2.840.10045.4.3.3' },
  'P-521': { hash: 'SHA-512', oid: '1.2.840.10045.4.3.4' },
};
const ED25519 = '1.3.101.112';

/**
 * Signs the DER of a to-be-signed structure (a request's or a certificate's
 * TBS part) with a Web Crypto private key, and returns the signature
 * algorithm to record with it and the signature as the structure stores it:
 * RSA PKCS #1 v1.5 with the key's own hash, ECDSA with the curve's hash
 * (SHA-256 for P-256, SHA-384 for P-384, SHA-512 for P-521) converted to DER,
 * or Ed25519. Throws a ToolError for any other key.
 */
export async function signTbs(
  tbs: Uint8Array,
  privateKey: CryptoKey,
): Promise<{ algorithm: AlgorithmIdentifier; signature: Uint8Array<ArrayBuffer> }> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new ToolError(s.noWebCrypto);
  const { pkijs, asn1js } = await loadPki();
  const data = Uint8Array.from(tbs);
  const algorithm = privateKey.algorithm as KeyAlgorithm & {
    hash?: { name: string };
    namedCurve?: string;
  };
  if (algorithm.name === 'RSASSA-PKCS1-v1_5') {
    const oid = RSA_SIGNATURES[algorithm.hash?.name ?? ''];
    if (!oid) throw new ToolError(s.unsupportedKey);
    const signature = await subtle.sign('RSASSA-PKCS1-v1_5', privateKey, data);
    return {
      algorithm: new pkijs.AlgorithmIdentifier({
        algorithmId: oid,
        algorithmParams: new asn1js.Null(),
      }),
      signature: new Uint8Array(signature),
    };
  }
  if (algorithm.name === 'ECDSA') {
    const choice = ECDSA_BY_CURVE[algorithm.namedCurve ?? ''];
    if (!choice) throw new ToolError(s.unsupportedKey);
    const raw = await subtle.sign({ name: 'ECDSA', hash: choice.hash }, privateKey, data);
    return {
      algorithm: new pkijs.AlgorithmIdentifier({ algorithmId: choice.oid }),
      signature: new Uint8Array(pkijs.createCMSECDSASignature(raw)),
    };
  }
  if (algorithm.name === 'Ed25519') {
    const signature = await subtle.sign('Ed25519', privateKey, data);
    return {
      algorithm: new pkijs.AlgorithmIdentifier({ algorithmId: ED25519 }),
      signature: new Uint8Array(signature),
    };
  }
  throw new ToolError(s.unsupportedKey);
}

/**
 * Checks a signature over `data` with a public key. 'valid' and 'invalid' are
 * answers; 'unchecked' means this browser could not check it at all: the
 * signature algorithm or the key is one Web Crypto does not have (DSA, GOST,
 * Ed448, an unknown OID), or the key could not be read.
 */
export async function verifySignature(input: {
  data: Uint8Array;
  signature: BitString;
  algorithm: AlgorithmIdentifier;
  publicKey: PublicKeyInfo;
}): Promise<'valid' | 'invalid' | 'unchecked'> {
  const data = Uint8Array.from(input.data);
  try {
    if (input.algorithm.algorithmId === ED25519) {
      const spki = Uint8Array.from(new Uint8Array(input.publicKey.toSchema().toBER()));
      const key = await crypto.subtle.importKey('spki', spki, 'Ed25519', false, ['verify']);
      const signature = Uint8Array.from(input.signature.valueBlock.valueHexView);
      return (await crypto.subtle.verify('Ed25519', key, signature, data)) ? 'valid' : 'invalid';
    }
    const { pkijs } = await loadPki();
    const verified = await pkijs
      .getCrypto(true)
      .verifyWithPublicKey(data, input.signature, input.publicKey, input.algorithm);
    return verified ? 'valid' : 'invalid';
  } catch {
    return 'unchecked';
  }
}
