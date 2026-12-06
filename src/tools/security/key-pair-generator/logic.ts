import { base64ToBytes, bytesToBase64 } from '@/engines/base64';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { MAX_COMMENT } from './limits';
import { armor, fingerprint, privateKeyFile, publicLine, type SshKey } from './openssh';
import type { Options } from './options';
import { s } from './strings';

export type Algorithm = Options['algorithm'];
export type Format = Options['format'];

export type KeyMaterial = {
  algorithm: Algorithm;
  publicJwk: JsonWebKey;
  privateJwk: JsonWebKey;
  spki: Uint8Array<ArrayBuffer>;
  pkcs8: Uint8Array<ArrayBuffer>;
};

export type KeyPairText = {
  publicKey: string;
  privateKey: string;
  publicFilename: string;
  privateFilename: string;
  fingerprint: { label: string; value: string };
};

export const ALGORITHM_NAMES: Record<Algorithm, string> = {
  ed25519: s.ed25519,
  'ecdsa-p256': s.ecdsaP256,
  'ecdsa-p384': s.ecdsaP384,
  'rsa-2048': s.rsa2048,
  'rsa-3072': s.rsa3072,
  'rsa-4096': s.rsa4096,
};

type GenParams = RsaHashedKeyGenParams | EcKeyGenParams | { name: string };

function params(algorithm: Algorithm): GenParams {
  switch (algorithm) {
    case 'ed25519':
      return { name: 'Ed25519' };
    case 'ecdsa-p256':
      return { name: 'ECDSA', namedCurve: 'P-256' };
    case 'ecdsa-p384':
      return { name: 'ECDSA', namedCurve: 'P-384' };
    default:
      // The usage chosen here (signing with SHA-256) does not change the key
      // material: the exported key works for any RSA scheme.
      return {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: Number(algorithm.slice(4)),
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      };
  }
}

function subtleCrypto(): SubtleCrypto {
  const subtle = (globalThis as { crypto?: Crypto }).crypto?.subtle;
  if (!subtle) throw new ToolError(s.noSubtle);
  return subtle;
}

/** A fresh key pair from Web Crypto, exported in every form the formats below need. */
export async function generateKeyMaterial(
  algorithm: Algorithm,
  subtle: SubtleCrypto = subtleCrypto(),
): Promise<KeyMaterial> {
  let pair: CryptoKeyPair;
  try {
    pair = (await subtle.generateKey(params(algorithm), true, ['sign', 'verify'])) as CryptoKeyPair;
  } catch (error) {
    // Older Safari, Firefox and Chrome reject the Ed25519 name outright.
    if (algorithm === 'ed25519') throw new ToolError(s.noEd25519);
    throw error;
  }
  const [publicJwk, privateJwk, spki, pkcs8] = await Promise.all([
    subtle.exportKey('jwk', pair.publicKey),
    subtle.exportKey('jwk', pair.privateKey),
    subtle.exportKey('spki', pair.publicKey),
    subtle.exportKey('pkcs8', pair.privateKey),
  ]);
  return {
    algorithm,
    publicJwk,
    privateJwk,
    spki: new Uint8Array(spki),
    pkcs8: new Uint8Array(pkcs8),
  };
}

function member(jwk: JsonWebKey, name: keyof JsonWebKey): Uint8Array {
  const value = jwk[name];
  if (typeof value !== 'string') throw new Error(`The exported key has no ${name}.`);
  return base64ToBytes(value);
}

/** The private JWK in the shape the OpenSSH writer takes. */
export function toSshKey(material: KeyMaterial): SshKey {
  const jwk = material.privateJwk;
  if (material.algorithm === 'ed25519') {
    return { kind: 'ed25519', publicKey: member(jwk, 'x'), seed: member(jwk, 'd') };
  }
  if (material.algorithm.startsWith('ecdsa')) {
    return {
      kind: 'ecdsa',
      curve: material.algorithm === 'ecdsa-p256' ? 'nistp256' : 'nistp384',
      point: new Uint8Array([4, ...member(jwk, 'x'), ...member(jwk, 'y')]),
      d: member(jwk, 'd'),
    };
  }
  return {
    kind: 'rsa',
    n: member(jwk, 'n'),
    e: member(jwk, 'e'),
    d: member(jwk, 'd'),
    p: member(jwk, 'p'),
    q: member(jwk, 'q'),
    qi: member(jwk, 'qi'),
  };
}

const PUBLIC_MEMBERS = ['kty', 'crv', 'x', 'y', 'n', 'e'] as const;
const PRIVATE_MEMBERS = ['d', 'p', 'q', 'dp', 'dq', 'qi'] as const;
// RFC 7638 §3.2: the thumbprint hashes only the required public members, in this order.
const THUMBPRINT_MEMBERS: Record<string, readonly string[]> = {
  OKP: ['crv', 'kty', 'x'],
  EC: ['crv', 'kty', 'x', 'y'],
  RSA: ['e', 'kty', 'n'],
};

/** The RFC 7638 JWK thumbprint (SHA-256, Base64URL), a standard key id. */
export async function jwkThumbprint(jwk: JsonWebKey, subtle: SubtleCrypto): Promise<string> {
  const record = jwk as Record<string, unknown>;
  const names = THUMBPRINT_MEMBERS[String(record.kty)] ?? [];
  const canonical = `{${names.map((name) => `"${name}":${JSON.stringify(record[name])}`).join(',')}}`;
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  return bytesToBase64(new Uint8Array(digest), true);
}

/**
 * The JWK without what Web Crypto adds for its own bookkeeping (key_ops, ext,
 * alg), with the thumbprint as kid, members in a readable order.
 */
export function cleanJwk(jwk: JsonWebKey, kid: string, withPrivate: boolean): string {
  const record = jwk as Record<string, unknown>;
  const out: Record<string, unknown> = { kid };
  const names = withPrivate ? [...PUBLIC_MEMBERS, ...PRIVATE_MEMBERS] : PUBLIC_MEMBERS;
  for (const name of names) if (typeof record[name] === 'string') out[name] = record[name];
  return `${JSON.stringify(out, null, 2)}\n`;
}

const SSH_FILE: Record<SshKey['kind'], string> = {
  ed25519: code`id_ed25519`,
  ecdsa: code`id_ecdsa`,
  rsa: code`id_rsa`,
};

export function checkComment(comment: string): string {
  const trimmed = comment.trim();
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) throw new ToolError(s.badComment);
  if ([...trimmed].length > MAX_COMMENT) throw new ToolError(s.commentTooLong(MAX_COMMENT));
  return trimmed;
}

function randomCheckint(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
}

/** The key pair written out in one format, with file names and a fingerprint. */
export async function formatKeyPair(
  material: KeyMaterial,
  format: Format,
  comment: string,
  subtle: SubtleCrypto = subtleCrypto(),
  checkint: number = randomCheckint(),
): Promise<KeyPairText> {
  const base = material.algorithm;
  if (format === 'openssh') {
    const key = toSshKey(material);
    const note = checkComment(comment);
    return {
      publicKey: `${publicLine(key, note)}\n`,
      privateKey: privateKeyFile(key, note, checkint),
      publicFilename: code`${SSH_FILE[key.kind]}.pub`,
      privateFilename: SSH_FILE[key.kind],
      fingerprint: { label: s.sshFingerprint, value: await fingerprint(key, subtle) },
    };
  }
  if (format === 'jwk') {
    const kid = await jwkThumbprint(material.publicJwk, subtle);
    return {
      publicKey: cleanJwk(material.publicJwk, kid, false),
      privateKey: cleanJwk(material.privateJwk, kid, true),
      publicFilename: code`${base}-public.jwk.json`,
      privateFilename: code`${base}-private.jwk.json`,
      fingerprint: { label: s.jwkThumbprint, value: kid },
    };
  }
  const digest = new Uint8Array(await subtle.digest('SHA-256', material.spki));
  return {
    publicKey: armor(bytesToBase64(material.spki), code`PUBLIC KEY`),
    privateKey: armor(bytesToBase64(material.pkcs8), code`PRIVATE KEY`),
    publicFilename: code`${base}-public.pem`,
    privateFilename: code`${base}-private.pem`,
    fingerprint: { label: s.spkiDigest, value: bytesToBase64(digest) },
  };
}
