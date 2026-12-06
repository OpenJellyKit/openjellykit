import { sha256 } from '@noble/hashes/sha2.js';
import { decryptBytes, encryptBytes, type RunOptions } from '@/engines/password-encryption';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

/*
 * Layout of what is hidden, all integers big-endian:
 *
 *   magic     4   "STEG"
 *   flags     1   bit 0: the payload is encrypted
 *   length    4   payload bytes
 *   payload   n   UTF-8 text, or a password-encryption envelope around it
 *   check     4   first 4 bytes of SHA-256(flags, length, payload)
 *
 * One bit goes in the lowest bit of the red, green and blue values of each
 * fully opaque pixel, in reading order. Pixels that are at all transparent
 * are skipped: browsers store them premultiplied, so their colours do not
 * survive a round trip through a canvas exactly. Alpha itself is never
 * changed, so the reader skips the same pixels the writer did.
 */

const MAGIC = Uint8Array.of(0x53, 0x54, 0x45, 0x47);
export const HEADER_BYTES = 9;
export const CHECK_BYTES = 4;
export const OVERHEAD = HEADER_BYTES + CHECK_BYTES;
export const FLAG_ENCRYPTED = 1;

export type Pixels = Uint8ClampedArray | Uint8Array;

export function opaquePixels(rgba: Pixels): number {
  let count = 0;
  for (let index = 3; index < rgba.length; index += 4) if (rgba[index] === 255) count += 1;
  return count;
}

/** How many payload bytes an image can carry. */
export function capacityBytes(rgba: Pixels): number {
  return Math.max(0, Math.floor((opaquePixels(rgba) * 3) / 8) - OVERHEAD);
}

function check(body: Uint8Array): Uint8Array {
  return sha256(body).subarray(0, CHECK_BYTES);
}

/** The bytes that get hidden: header, payload and check value. */
export function pack(payload: Uint8Array, flags: number): Uint8Array {
  const out = new Uint8Array(OVERHEAD + payload.length);
  out.set(MAGIC, 0);
  out[4] = flags;
  new DataView(out.buffer).setUint32(5, payload.length);
  out.set(payload, HEADER_BYTES);
  out.set(check(out.subarray(4, HEADER_BYTES + payload.length)), HEADER_BYTES + payload.length);
  return out;
}

/** Writes `data` into a copy of the pixels, one bit per colour channel of each opaque pixel. */
export function embed(rgba: Pixels, data: Uint8Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  const totalBits = data.length * 8;
  let bit = 0;
  for (let pixel = 0; pixel < out.length && bit < totalBits; pixel += 4) {
    if (out[pixel + 3] !== 255) continue;
    for (let channel = 0; channel < 3 && bit < totalBits; channel += 1) {
      const value = ((data[bit >> 3] ?? 0) >> (7 - (bit & 7))) & 1;
      const at = pixel + channel;
      out[at] = ((out[at] ?? 0) & 0xfe) | value;
      bit += 1;
    }
  }
  if (bit < totalBits) throw new ToolError(s.tooLong(data.length - OVERHEAD, capacityBytes(rgba)));
  return out;
}

/** Reads `count` bytes of hidden bits starting after `skipBytes`, or null if the image runs out. */
function readBits(rgba: Pixels, count: number, skipBytes = 0): Uint8Array | null {
  const out = new Uint8Array(count);
  const skip = skipBytes * 8;
  const end = skip + count * 8;
  let bit = 0;
  for (let pixel = 0; pixel < rgba.length && bit < end; pixel += 4) {
    if (rgba[pixel + 3] !== 255) continue;
    for (let channel = 0; channel < 3 && bit < end; channel += 1) {
      if (bit >= skip) {
        const index = bit - skip;
        out[index >> 3] =
          (out[index >> 3] ?? 0) | (((rgba[pixel + channel] ?? 0) & 1) << (7 - (index & 7)));
      }
      bit += 1;
    }
  }
  return bit < end ? null : out;
}

/** The hidden flags and payload, or null when the image holds nothing this tool wrote. */
export function extract(rgba: Pixels): { flags: number; payload: Uint8Array } | null {
  const header = readBits(rgba, HEADER_BYTES);
  if (!header || MAGIC.some((byte, index) => header[index] !== byte)) return null;
  const length = new DataView(header.buffer).getUint32(5);
  if (length > capacityBytes(rgba)) return null;
  const rest = readBits(rgba, length + CHECK_BYTES, HEADER_BYTES);
  if (!rest) return null;
  const body = new Uint8Array(5 + length);
  body.set(header.subarray(4), 0);
  body.set(rest.subarray(0, length), 5);
  const expected = check(body);
  if (expected.some((byte, index) => rest[length + index] !== byte)) return null;
  return { flags: header[4] ?? 0, payload: rest.slice(0, length) };
}

/** Hides a message, encrypting it first when a password is given. Returns new pixels. */
export async function hideMessage(
  rgba: Pixels,
  message: string,
  password: string,
  options: RunOptions = {},
): Promise<Uint8ClampedArray> {
  if (!message) throw new ToolError(s.enterMessage);
  const text = new TextEncoder().encode(message);
  const payload = password ? await encryptBytes(text, password, { kind: 'text' }, options) : text;
  const available = capacityBytes(rgba);
  if (payload.length > available) throw new ToolError(s.tooLong(payload.length, available));
  return embed(rgba, pack(payload, password ? FLAG_ENCRYPTED : 0));
}

export type Revealed = { text: string; encrypted: boolean };

/** Finds and, if needed, decrypts a hidden message. */
export async function revealMessage(
  rgba: Pixels,
  password: string,
  options: RunOptions = {},
): Promise<Revealed> {
  const found = extract(rgba);
  if (!found) throw new ToolError(s.noMessage);
  const encrypted = (found.flags & FLAG_ENCRYPTED) !== 0;
  let bytes = found.payload;
  if (encrypted) {
    if (!password) throw new ToolError(s.needsPassword);
    const opened = await decryptBytes(bytes, password, options);
    if (opened.meta.kind !== 'text') throw new ToolError(s.noMessage);
    bytes = opened.bytes;
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encrypted };
  } catch {
    throw new ToolError(s.noMessage);
  }
}

/** Bytes the encryption envelope adds to a text message: header, description record, tags. */
export const ENVELOPE_BYTES = 93;

/** How many bytes of message text fit: characters for plain English, fewer for other scripts. */
export function messageCapacity(bytes: number, encrypted: boolean): number {
  return Math.max(0, encrypted ? bytes - ENVELOPE_BYTES : bytes);
}
