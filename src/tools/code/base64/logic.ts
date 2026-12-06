import { decodeText, encodeText } from '@/engines/base64';
import type { Base64Options } from './options';
import { s } from './strings';

export type { Base64Options };

export function bytesToHex(bytes: Uint8Array, separator = ' '): string {
  const parts: string[] = [];
  for (const byte of bytes) parts.push(byte.toString(16).padStart(2, '0'));
  return parts.join(separator);
}

export type Base64Result = { output: string; note?: string };

/**
 * One direction of the tool. Encoding and decoding belong to the Base64
 * engine; what this adds is the tool's own decision to show bytes that are not
 * text as hexadecimal rather than as a garbled string.
 */
export function convertBase64(input: string, options: Base64Options): Base64Result {
  if (options.mode === 'encode') return { output: encodeText(input, options.urlSafe) };

  const { text, bytes } = decodeText(input);
  if (text === null) return { output: bytesToHex(bytes), note: s.binaryNote(bytes.length) };
  if (text.charCodeAt(0) !== 0xfeff) return { output: text };
  return { output: text, note: s.bomNote };
}
