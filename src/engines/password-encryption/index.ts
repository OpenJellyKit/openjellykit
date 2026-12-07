/**
 * Password encryption engine: one versioned envelope format for text and
 * files, built only on Web Crypto (PBKDF2-HMAC-SHA256 and AES-256-GCM).
 *
 * Used by the text encryption tools (which carry the envelope as Base64) and
 * the file encryption tools (which save it as a .enc file).
 *
 * Layout, all integers big-endian:
 *
 *   header (38 bytes)
 *     0  magic        4   0x89 'E' 'N' 'C'
 *     4  version      1   1
 *     5  kdf          1   1 = PBKDF2-HMAC-SHA256
 *     6  iterations   4
 *     10 salt         16
 *     26 chunk size   4   plaintext bytes per data record
 *     30 nonce prefix 8
 *   records, each: length (4) then AES-GCM ciphertext with its 16-byte tag
 *     record 0      a small JSON description (kind, and a file's name and type)
 *     records 1..n  the content in chunks of `chunk size`; there is always at
 *                   least one, empty for empty content
 *
 * Record i is sealed with the IV `nonce prefix || u32(i)` and the additional
 * data `header || u8(last)`, where `last` is 1 for the final record only. The
 * header is therefore authenticated by every record, records cannot be
 * reordered (the IV would differ) and a file cut short at a record boundary
 * fails, because its new last record was sealed as "not last".
 */
import { ToolError, throwIfAborted } from '@/lib/errors';
import { s } from './strings';

/** The engine's messages, so a tool's tests can assert the words a person sees. */
export const messages = s;

export const FORMAT_VERSION = 1;
export const KDF_PBKDF2_SHA256 = 1;
export const DEFAULT_ITERATIONS = 600_000;
export const DEFAULT_CHUNK_SIZE = 1024 * 1024;
export const HEADER_BYTES = 38;
export const SALT_BYTES = 16;
export const TAG_BYTES = 16;
export const MAGIC = Uint8Array.of(0x89, 0x45, 0x4e, 0x43);

/** Bounds that a header read from a file must respect, so a forged one cannot exhaust the page. */
export const MIN_ITERATIONS = 1_000;
export const MAX_ITERATIONS = 10_000_000;
export const MIN_CHUNK_SIZE = 1024;
export const MAX_CHUNK_SIZE = 64 * 1024 * 1024;
const MAX_META_BYTES = 64 * 1024;
const MAX_RECORDS = 0xffff_ffff;

export type Meta = { kind: 'text' } | { kind: 'file'; name: string; type: string };

/** Where encrypted or plain bytes come from: a byte array or a Blob, read a piece at a time. */
export type Source = {
  size: number;
  read(offset: number, length: number): Promise<Uint8Array<ArrayBuffer>>;
};

export type RandomBytes = (length: number) => Uint8Array<ArrayBuffer>;

export type RunOptions = {
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
  /** A cache shared between runs, so typing does not repeat the slow key derivation. */
  keys?: KeyCache;
  iterations?: number;
  chunkSize?: number;
  random?: RandomBytes;
  /**
   * Receives each output piece as it is made, instead of the result collecting
   * them, so a caller can move a large output into Blobs as it goes.
   */
  onPart?: (part: Uint8Array<ArrayBuffer>) => void;
};

export const secureRandomBytes: RandomBytes = (length) => {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
};

export function bytesSource(bytes: Uint8Array): Source {
  return {
    size: bytes.length,
    read: async (offset, length) => bytes.slice(offset, offset + length),
  };
}

export function blobSource(blob: Blob): Source {
  return {
    size: blob.size,
    read: async (offset, length) =>
      new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer()),
  };
}

function preparePassword(password: string): Uint8Array<ArrayBuffer> {
  if (password.length === 0) throw new ToolError(s.noPassword);
  // The same password typed on two systems can arrive in different Unicode forms.
  return new TextEncoder().encode(password.normalize('NFC'));
}

function subtle(): SubtleCrypto {
  const candidate = globalThis.crypto?.subtle;
  if (!candidate) throw new ToolError(s.noWebCrypto);
  return candidate;
}

/** PBKDF2-HMAC-SHA256 to 32 bytes. Exposed for tests against published vectors. */
export async function deriveKeyBytes(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const api = subtle();
  const material = await api.importKey('raw', preparePassword(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await api.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    256,
  );
  return new Uint8Array(bits);
}

async function deriveKey(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<CryptoKey> {
  const api = subtle();
  const raw = await deriveKeyBytes(password, salt, iterations);
  try {
    return await api.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  } finally {
    raw.fill(0);
  }
}

type Derived = { salt: Uint8Array<ArrayBuffer>; iterations: number; key: Promise<CryptoKey> };

export type KeyCache = {
  forEncrypt(password: string, iterations: number, random: RandomBytes): Derived;
  forDecrypt(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Derived;
  clear(): void;
};

/**
 * Remembers the last key derived for encryption and for decryption. Reusing a
 * salt for one password is safe here because every envelope still has its own
 * random nonce prefix.
 */
export function createKeyCache(): KeyCache {
  let encrypting: (Derived & { password: string }) | null = null;
  let decrypting: (Derived & { password: string; saltHex: string }) | null = null;
  const hex = (bytes: Uint8Array) =>
    Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return {
    forEncrypt(password, iterations, random) {
      if (encrypting?.password !== password || encrypting.iterations !== iterations) {
        preparePassword(password);
        const salt = random(SALT_BYTES);
        const entry = { password, iterations, salt, key: deriveKey(password, salt, iterations) };
        entry.key.catch(() => {
          if (encrypting === entry) encrypting = null;
        });
        encrypting = entry;
      }
      return encrypting;
    },
    forDecrypt(password, salt, iterations) {
      const saltHex = hex(salt);
      if (
        decrypting?.password !== password ||
        decrypting.saltHex !== saltHex ||
        decrypting.iterations !== iterations
      ) {
        preparePassword(password);
        const entry = {
          password,
          saltHex,
          iterations,
          salt,
          key: deriveKey(password, salt, iterations),
        };
        entry.key.catch(() => {
          if (decrypting === entry) decrypting = null;
        });
        decrypting = entry;
      }
      return decrypting;
    },
    clear() {
      encrypting = null;
      decrypting = null;
    },
  };
}

function u32(value: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value);
  return bytes;
}

function readU32(bytes: Uint8Array, offset: number): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset);
}

function concat(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function iv(prefix: Uint8Array, index: number): Uint8Array<ArrayBuffer> {
  return concat([prefix, u32(index)]);
}

function aad(header: Uint8Array, last: boolean): Uint8Array<ArrayBuffer> {
  return concat([header, Uint8Array.of(last ? 1 : 0)]);
}

function encodeMeta(meta: Meta): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(JSON.stringify(meta));
}

function decodeMeta(bytes: Uint8Array): Meta {
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new ToolError(s.badMetadata);
  }
  if (typeof parsed !== 'object' || parsed === null) throw new ToolError(s.badMetadata);
  const record = parsed as Record<string, unknown>;
  if (record.kind === 'text') return { kind: 'text' };
  if (
    record.kind === 'file' &&
    typeof record.name === 'string' &&
    typeof record.type === 'string'
  ) {
    return { kind: 'file', name: record.name, type: record.type };
  }
  throw new ToolError(s.badMetadata);
}

function buildHeader(
  iterations: number,
  salt: Uint8Array,
  chunkSize: number,
  noncePrefix: Uint8Array,
): Uint8Array<ArrayBuffer> {
  return concat([
    MAGIC,
    Uint8Array.of(FORMAT_VERSION, KDF_PBKDF2_SHA256),
    u32(iterations),
    salt,
    u32(chunkSize),
    noncePrefix,
  ]);
}

/** True when the bytes start with the envelope's magic number. */
export function looksEncrypted(start: Uint8Array): boolean {
  return start.length >= MAGIC.length && MAGIC.every((byte, index) => start[index] === byte);
}

/**
 * Encrypts a source. Returns the envelope as a list of parts (header and
 * records), so a large file can become a Blob without one more copy. The list
 * is empty when `onPart` takes the parts instead.
 */
export async function encrypt(
  source: Source,
  password: string,
  meta: Meta,
  options: RunOptions = {},
): Promise<Uint8Array<ArrayBuffer>[]> {
  const { signal, onProgress } = options;
  const api = subtle();
  const iterations = options.iterations ?? DEFAULT_ITERATIONS;
  const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const random = options.random ?? secureRandomBytes;
  if (Math.ceil(source.size / chunkSize) + 1 > MAX_RECORDS) throw new ToolError(s.tooLarge);

  const derived = options.keys
    ? options.keys.forEncrypt(password, iterations, random)
    : (() => {
        preparePassword(password);
        const salt = random(SALT_BYTES);
        return { salt, iterations, key: deriveKey(password, salt, iterations) };
      })();
  const noncePrefix = random(8);
  const header = buildHeader(iterations, derived.salt, chunkSize, noncePrefix);
  const key = await derived.key;
  throwIfAborted(signal);

  const parts: Uint8Array<ArrayBuffer>[] = [];
  const emit = (part: Uint8Array<ArrayBuffer>) =>
    options.onPart ? options.onPart(part) : parts.push(part);
  emit(header);
  const seal = async (index: number, plain: Uint8Array<ArrayBuffer>, last: boolean) => {
    const sealed = new Uint8Array(
      await api.encrypt(
        { name: 'AES-GCM', iv: iv(noncePrefix, index), additionalData: aad(header, last) },
        key,
        plain,
      ),
    );
    emit(u32(sealed.length));
    emit(sealed);
  };

  await seal(0, encodeMeta(meta), false);
  let index = 1;
  let offset = 0;
  do {
    const length = Math.min(chunkSize, source.size - offset);
    const plain = await source.read(offset, length);
    offset += length;
    await seal(index, plain, offset >= source.size);
    index += 1;
    throwIfAborted(signal);
    onProgress?.(source.size === 0 ? 1 : offset / source.size);
  } while (offset < source.size);
  return parts;
}

/** Decrypts an envelope. Returns its description and the content as parts. */
export async function decrypt(
  source: Source,
  password: string,
  options: RunOptions = {},
): Promise<{ meta: Meta; parts: Uint8Array<ArrayBuffer>[] }> {
  const { signal, onProgress } = options;
  preparePassword(password);
  const api = subtle();
  const header = await source.read(0, Math.min(HEADER_BYTES, source.size));
  if (!looksEncrypted(header)) {
    throw new ToolError(s.notEncrypted, { detail: s.notEncryptedDetail });
  }
  if (header.length < HEADER_BYTES) throw new ToolError(s.tooShort);
  const version = header[4] ?? 0;
  if (version !== FORMAT_VERSION) throw new ToolError(s.unsupportedVersion(version));
  if (header[5] !== KDF_PBKDF2_SHA256) throw new ToolError(s.unsupportedKdf);
  const iterations = readU32(header, 6);
  const salt = header.slice(10, 26);
  const chunkSize = readU32(header, 26);
  const noncePrefix = header.slice(30, 38);
  if (
    iterations < MIN_ITERATIONS ||
    iterations > MAX_ITERATIONS ||
    chunkSize < MIN_CHUNK_SIZE ||
    chunkSize > MAX_CHUNK_SIZE
  ) {
    throw new ToolError(s.damagedHeader);
  }

  const derived = options.keys
    ? options.keys.forDecrypt(password, salt, iterations)
    : { key: deriveKey(password, salt, iterations) };
  const key = await derived.key;
  throwIfAborted(signal);

  let offset = HEADER_BYTES;
  let index = 0;
  let meta: Meta | null = null;
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (;;) {
    if (offset === source.size) throw new ToolError(index === 0 ? s.tooShort : s.truncated);
    if (offset + 4 > source.size) throw new ToolError(s.truncated);
    const length = readU32(await source.read(offset, 4), 0);
    const limit = (index === 0 ? MAX_META_BYTES : chunkSize) + TAG_BYTES;
    if (length < TAG_BYTES || length > limit) {
      throw new ToolError(index === 0 ? s.wrongPassword : s.damaged);
    }
    if (offset + 4 + length > source.size) throw new ToolError(s.truncated);
    const sealed = await source.read(offset + 4, length);
    offset += 4 + length;
    // Only a content record can be the last one, and only when nothing follows it.
    const atEnd = offset === source.size;
    const last = index > 0 && atEnd;
    let plain: Uint8Array<ArrayBuffer>;
    try {
      plain = new Uint8Array(
        await api.decrypt(
          { name: 'AES-GCM', iv: iv(noncePrefix, index), additionalData: aad(header, last) },
          key,
          sealed,
        ),
      );
    } catch {
      if (index === 0) {
        throw new ToolError(s.wrongPassword, { detail: s.wrongPasswordDetail });
      }
      // Sealed with the other flag: either the content was cut short, or more follows its end.
      const otherwise = await api
        .decrypt(
          { name: 'AES-GCM', iv: iv(noncePrefix, index), additionalData: aad(header, !last) },
          key,
          sealed,
        )
        .then(
          () => true,
          () => false,
        );
      throw new ToolError(otherwise ? (last ? s.truncated : s.trailing) : s.damaged);
    }
    throwIfAborted(signal);
    if (index === 0) {
      if (atEnd) throw new ToolError(s.truncated);
      meta = decodeMeta(plain);
    } else {
      if (options.onPart) options.onPart(plain);
      else parts.push(plain);
    }
    onProgress?.(offset / source.size);
    index += 1;
    if (atEnd && index > 1 && meta) return { meta, parts };
  }
}

/** Encrypts bytes in memory. For text and small inputs. */
export async function encryptBytes(
  bytes: Uint8Array,
  password: string,
  meta: Meta,
  options: RunOptions = {},
): Promise<Uint8Array<ArrayBuffer>> {
  return concat(await encrypt(bytesSource(bytes), password, meta, options));
}

/** Decrypts an envelope held in memory. */
export async function decryptBytes(
  envelope: Uint8Array,
  password: string,
  options: RunOptions = {},
): Promise<{ meta: Meta; bytes: Uint8Array<ArrayBuffer> }> {
  const { meta, parts } = await decrypt(bytesSource(envelope), password, options);
  return { meta, bytes: concat(parts) };
}
