/**
 * The OpenSSH key formats, written by hand because Web Crypto knows nothing
 * of them: the public key line (RFC 4253 §6.6, RFC 5656, RFC 8709) and the
 * unencrypted "openssh-key-v1" private key container (PROTOCOL.key in the
 * OpenSSH sources).
 */
import { bytesToBase64 } from '@/engines/base64';
import { code } from '@/lib/strings';

const encoder = new TextEncoder();

export function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function uint32(value: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value >>> 0);
  return out;
}

/** An SSH "string": a 32-bit big-endian length, then the bytes. */
export function sshString(value: Uint8Array | string): Uint8Array {
  const bytes = typeof value === 'string' ? encoder.encode(value) : value;
  return concat([uint32(bytes.length), bytes]);
}

/**
 * An SSH "mpint" from an unsigned big-endian magnitude: leading zero bytes
 * removed, then one zero byte added back if the top bit is set, so the
 * two's-complement reading stays positive. Zero is the empty string.
 */
export function mpint(magnitude: Uint8Array): Uint8Array {
  let start = 0;
  while (start < magnitude.length && magnitude[start] === 0) start += 1;
  const trimmed = magnitude.subarray(start);
  const needsZero = trimmed.length > 0 && (trimmed[0] ?? 0) & 0x80;
  return sshString(needsZero ? concat([new Uint8Array([0]), trimmed]) : trimmed);
}

export type SshKey =
  | { kind: 'ed25519'; publicKey: Uint8Array; seed: Uint8Array }
  | { kind: 'ecdsa'; curve: 'nistp256' | 'nistp384'; point: Uint8Array; d: Uint8Array }
  | {
      kind: 'rsa';
      n: Uint8Array;
      e: Uint8Array;
      d: Uint8Array;
      p: Uint8Array;
      q: Uint8Array;
      qi: Uint8Array;
    };

export function keyType(key: SshKey): string {
  if (key.kind === 'ed25519') return code`ssh-ed25519`;
  if (key.kind === 'rsa') return code`ssh-rsa`;
  return code`ecdsa-sha2-${key.curve}`;
}

/** The public key blob: what the public key line carries in Base64. */
export function publicBlob(key: SshKey): Uint8Array<ArrayBuffer> {
  const type = sshString(keyType(key));
  if (key.kind === 'ed25519') return concat([type, sshString(key.publicKey)]);
  if (key.kind === 'rsa') return concat([type, mpint(key.e), mpint(key.n)]);
  return concat([type, sshString(key.curve), sshString(key.point)]);
}

function privateFields(key: SshKey): Uint8Array[] {
  if (key.kind === 'ed25519') {
    return [sshString(key.publicKey), sshString(concat([key.seed, key.publicKey]))];
  }
  if (key.kind === 'rsa') {
    return [key.n, key.e, key.d, key.qi, key.p, key.q].map(mpint);
  }
  return [sshString(key.curve), sshString(key.point), mpint(key.d)];
}

/** `ssh-ed25519 AAAA… comment`, as it goes into authorized_keys. */
export function publicLine(key: SshKey, comment: string): string {
  const line = `${keyType(key)} ${bytesToBase64(publicBlob(key))}`;
  return comment ? `${line} ${comment}` : line;
}

const MAGIC = encoder.encode('openssh-key-v1\0');
// With no cipher, OpenSSH pads the private section to its 8-byte block size.
const BLOCK = 8;

/**
 * An unencrypted OpenSSH private key file. `checkint` is any 32-bit value;
 * OpenSSH writes it twice so a wrong passphrase can be detected, and it is
 * random in real keys.
 */
export function privateKeyFile(key: SshKey, comment: string, checkint: number): string {
  const section = concat([
    uint32(checkint),
    uint32(checkint),
    sshString(keyType(key)),
    ...privateFields(key),
    sshString(comment),
  ]);
  const padLength = (BLOCK - (section.length % BLOCK)) % BLOCK;
  const padding = Uint8Array.from({ length: padLength }, (_, index) => index + 1);
  const body = concat([
    MAGIC,
    sshString('none'),
    sshString('none'),
    sshString(new Uint8Array()),
    uint32(1),
    sshString(publicBlob(key)),
    sshString(concat([section, padding])),
  ]);
  return armor(bytesToBase64(body), code`OPENSSH PRIVATE KEY`, 70);
}

/** PEM-style armour: the Base64 body wrapped at `width` between BEGIN and END lines. */
export function armor(base64: string, label: string, width = 64): string {
  const lines = base64.match(new RegExp(`.{1,${width}}`, 'g')) ?? [];
  return [`-----BEGIN ${label}-----`, ...lines, `-----END ${label}-----`, ''].join('\n');
}

/** `SHA256:…`, as ssh-keygen -l prints it: unpadded Base64 of the blob's SHA-256. */
export async function fingerprint(key: SshKey, subtle: SubtleCrypto): Promise<string> {
  const digest = new Uint8Array(await subtle.digest('SHA-256', publicBlob(key)));
  return code`SHA256:${bytesToBase64(digest).replace(/=+$/, '')}`;
}
