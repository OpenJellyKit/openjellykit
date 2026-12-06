/**
 * Base64 engine: bytes to Base64 text and back, in the standard and the
 * URL-safe alphabet.
 *
 * Used by the Base64 tool and its decoder route, by the hash generator (for
 * Base64 digests) and by the JWT decoder (for token sections). Everything is
 * synchronous and dependency-free.
 */
import { ToolError } from '@/lib/errors';
import { s } from './strings';

// String.fromCharCode takes its bytes as arguments; this stays under every
// engine's argument limit.
const CHUNK = 0x8000;

/** Encodes bytes. `urlSafe` uses - and _ and drops the = padding (RFC 4648 §5). */
export function bytesToBase64(bytes: Uint8Array, urlSafe = false): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK));
  }
  const standard = btoa(binary);
  return urlSafe ? standard.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : standard;
}

/**
 * Decodes standard or URL-safe Base64. Whitespace is ignored and missing
 * padding is tolerated. Throws a ToolError, written for the person who pasted
 * the text, for anything else.
 */
export function base64ToBytes(text: string): Uint8Array<ArrayBuffer> {
  const compact = text.replace(/\s+/g, '');
  const invalid = /[^A-Za-z0-9+/\-_=]/.exec(compact);
  if (invalid) throw new ToolError(s.invalid, { detail: s.badCharacter(invalid[0]) });
  const unpadded = compact.replace(/=+$/, '');
  if (unpadded.includes('=')) throw new ToolError(s.invalid, { detail: s.misplacedPadding });
  if (unpadded.length % 4 === 1) throw new ToolError(s.invalid, { detail: s.badLength });
  const standard = unpadded.replace(/-/g, '+').replace(/_/g, '/');
  const padded = standard + '='.repeat((4 - (standard.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** Encodes text through UTF-8, so any Unicode survives the round trip. */
export function encodeText(text: string, urlSafe = false): string {
  return bytesToBase64(new TextEncoder().encode(text), urlSafe);
}

/**
 * The text some Base64 stands for, or null when the bytes are not valid UTF-8
 * (a file or a key rather than a message). Throws like `base64ToBytes`.
 *
 * A leading byte order mark is kept as U+FEFF. By default TextDecoder drops
 * those three bytes, and the text would no longer encode back to its input.
 */
export function decodeText(text: string): { text: string | null; bytes: Uint8Array<ArrayBuffer> } {
  const bytes = base64ToBytes(text);
  try {
    return {
      text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes),
      bytes,
    };
  } catch {
    return { text: null, bytes };
  }
}
