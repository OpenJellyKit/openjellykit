import { base64ToBytes, bytesToBase64 } from '@/engines/base64';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { MAX_PAYLOAD_CHARS, type Options } from './options';
import { s } from './strings';

export type Alg = Options['alg'];

export type KeyInfo =
  { kind: 'secret'; secret: string } | { kind: 'pair'; publicPem: string; privatePem: string };

export type KeyMaterial = { key: CryptoKey | Uint8Array<ArrayBuffer>; info: KeyInfo };

export type Signed = {
  token: string;
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  /** The throwaway key, when the token was signed with one. */
  generated: KeyInfo | null;
  /** A remark about the key the person supplied, such as a short secret. */
  warning: string | null;
};

const loadJose = () => import('jose');

/** RFC 7518 3.2: an HMAC key at least as long as the hash output. */
const HMAC_BYTES: Partial<Record<Alg, number>> = { HS256: 32, HS384: 48, HS512: 64 };

export const isHmac = (alg: Alg) => alg in HMAC_BYTES;

function cryptoAvailable() {
  if (!globalThis.crypto?.subtle) throw new ToolError(s.noCrypto);
}

function isUnsupported(error: unknown): boolean {
  const name = error instanceof Error ? error.name : '';
  const code = (error as { code?: unknown } | null)?.code;
  return (
    name === 'NotSupportedError' || name === 'JOSENotSupported' || code === 'ERR_JOSE_NOT_SUPPORTED'
  );
}

/** A fresh key for the algorithm, with the material a person needs to verify with it. */
export async function makeThrowawayKey(alg: Alg): Promise<KeyMaterial> {
  cryptoAvailable();
  const bytes = HMAC_BYTES[alg];
  if (bytes) {
    const secret = new Uint8Array(bytes);
    crypto.getRandomValues(secret);
    return { key: secret, info: { kind: 'secret', secret: bytesToBase64(secret, true) } };
  }
  const { generateKeyPair, exportPKCS8, exportSPKI } = await loadJose();
  try {
    const pair = await generateKeyPair(alg, {
      extractable: true,
      crv: alg === 'EdDSA' ? code`Ed25519` : undefined,
    });
    return {
      key: pair.privateKey,
      info: {
        kind: 'pair',
        publicPem: await exportSPKI(pair.publicKey),
        privatePem: await exportPKCS8(pair.privateKey),
      },
    };
  } catch (error) {
    if (alg === 'EdDSA' && isUnsupported(error)) throw new ToolError(s.noEd25519);
    throw error;
  }
}

const throwaway = new Map<Alg, Promise<KeyMaterial>>();

/** One throwaway key per algorithm for the life of the page, so editing claims keeps the key. */
export function throwawayKey(alg: Alg): Promise<KeyMaterial> {
  let key = throwaway.get(alg);
  if (!key) {
    key = makeThrowawayKey(alg);
    key.catch(() => throwaway.delete(alg));
    throwaway.set(alg, key);
  }
  return key;
}

/** Recognises the PEM blocks people paste by mistake and says what to do instead. */
export function checkPem(pem: string): void {
  const text = pem.trim();
  if (!text) throw new ToolError(s.emptyKey);
  if (text.includes('BEGIN RSA PRIVATE KEY')) throw new ToolError(s.pkcs1Key);
  if (text.includes('BEGIN EC PRIVATE KEY')) throw new ToolError(s.sec1Key);
  if (text.includes('BEGIN ENCRYPTED PRIVATE KEY')) throw new ToolError(s.encryptedKey);
  if (/BEGIN (RSA )?PUBLIC KEY|BEGIN CERTIFICATE/.test(text)) throw new ToolError(s.publicKeyGiven);
  if (!/-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----/.test(text)) {
    throw new ToolError(s.notPem);
  }
}

async function ownKey(
  options: Options,
): Promise<{ key: KeyMaterial['key']; warning: string | null }> {
  const alg = options.alg;
  const needed = HMAC_BYTES[alg];
  if (needed) {
    if (!options.secret) throw new ToolError(s.emptySecret);
    let secret: Uint8Array<ArrayBuffer>;
    if (options.secretEncoding === 'base64') {
      try {
        secret = base64ToBytes(options.secret);
      } catch {
        throw new ToolError(s.badBase64Secret);
      }
      if (secret.length === 0) throw new ToolError(s.badBase64Secret);
    } else {
      secret = new TextEncoder().encode(options.secret);
    }
    return {
      key: secret,
      warning: secret.length < needed ? s.shortSecret(secret.length, needed) : null,
    };
  }
  checkPem(options.privateKey);
  const { importPKCS8 } = await loadJose();
  try {
    return { key: await importPKCS8(options.privateKey.trim(), alg), warning: null };
  } catch (error) {
    if (alg === 'EdDSA' && isUnsupported(error)) throw new ToolError(s.noEd25519);
    throw new ToolError(s.wrongKey(alg));
  }
}

/** Parses the claims and applies the time claims the options ask for. */
export function buildPayload(options: Options, nowSeconds: number): Record<string, unknown> {
  if (options.payload.length > MAX_PAYLOAD_CHARS) {
    throw new ToolError(s.payloadTooLarge(MAX_PAYLOAD_CHARS / 1024));
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(options.payload.trim() || '{}');
  } catch (error) {
    throw new ToolError(s.badJson(error instanceof Error ? error.message : String(error)));
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new ToolError(s.notObject);
  }
  const payload = parsed as Record<string, unknown>;
  if (options.issuedAt) payload.iat = nowSeconds;
  if (options.expiresIn > 0) payload.exp = nowSeconds + Math.round(options.expiresIn * 60);
  for (const claim of ['iat', 'exp', 'nbf']) {
    if (
      claim in payload &&
      (typeof payload[claim] !== 'number' || !Number.isFinite(payload[claim]))
    ) {
      throw new ToolError(s.badClaim(claim));
    }
  }
  return payload;
}

export async function signJwt(
  options: Options,
  nowSeconds = Math.floor(Date.now() / 1000),
  getThrowaway: (alg: Alg) => Promise<KeyMaterial> = throwawayKey,
): Promise<Signed> {
  cryptoAvailable();
  const payload = buildPayload(options, nowSeconds);
  const header: Record<string, unknown> = { alg: options.alg, typ: 'JWT' };
  const kid = options.kid.trim();
  if (kid) header.kid = kid;

  let key: KeyMaterial['key'];
  let generated: KeyInfo | null = null;
  let warning: string | null = null;
  if (options.keySource === 'random') {
    const material = await getThrowaway(options.alg);
    key = material.key;
    generated = material.info;
  } else {
    ({ key, warning } = await ownKey(options));
  }

  const { SignJWT } = await loadJose();
  try {
    const token = await new SignJWT(payload)
      .setProtectedHeader({ ...header, alg: options.alg })
      .sign(key);
    return { token, header, payload, generated, warning };
  } catch (error) {
    if (error instanceof ToolError) throw error;
    if (error instanceof Error && /modulusLength/.test(error.message)) {
      throw new ToolError(s.shortRsa);
    }
    if (options.alg === 'EdDSA' && isUnsupported(error)) throw new ToolError(s.noEd25519);
    throw new ToolError(s.wrongKey(options.alg));
  }
}
