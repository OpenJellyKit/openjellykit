/** Data-URL decoding helper, split out of `@/lib/files` for tree-shaking. */
import { ToolError } from './errors';
import { code } from './strings';
import { s } from '@/strings/files';

/**
 * Turns a data URL into a Blob. Parameters such as `;charset=utf-8` are
 * allowed; a damaged payload is a ToolError, never a raw decoding error.
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:([^,]*),(.*)$/is.exec(dataUrl);
  if (!match) throw new ToolError(s.badDataUrl);
  const [, header = '', payload = ''] = match;
  const [mime = '', ...parameters] = header.split(';').map((part) => part.trim());
  const base64 = parameters.some((part) => part.toLowerCase() === 'base64');
  try {
    const bytes = percentDecode(payload);
    if (!base64) return new Blob([bytes], { type: mime });
    const binary = atob(latin1(bytes));
    const decoded = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1)
      decoded[index] = binary.charCodeAt(index);
    return new Blob([decoded], { type: mime });
  } catch (cause) {
    throw new ToolError(s.damagedDataUrl, { cause });
  }
}

/** Bytes as a string of one character per byte, in slices short enough to spread. */
function latin1(bytes: Uint8Array): string {
  let text = '';
  for (let start = 0; start < bytes.length; start += 0x8000)
    text += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  return text;
}

/**
 * The bytes a URL payload stands for: its text as UTF-8, with each %XX as the
 * byte it names. Unlike decodeURIComponent, the bytes need not be UTF-8, so a
 * payload in another charset ("caf%E9") keeps them. A "%" that names no byte
 * is an error.
 */
function percentDecode(payload: string): Uint8Array<ArrayBuffer> {
  const source = new TextEncoder().encode(payload);
  const bytes = new Uint8Array(source.length);
  let length = 0;
  for (let index = 0; index < source.length; index += 1) {
    const byte = source[index] ?? 0;
    if (byte !== 0x25) {
      bytes[length++] = byte;
      continue;
    }
    const hex = String.fromCharCode(source[index + 1] ?? 0, source[index + 2] ?? 0);
    if (!/^[\da-f]{2}$/i.test(hex)) throw new URIError(code`%${hex}`);
    bytes[length++] = Number.parseInt(hex, 16);
    index += 2;
  }
  return bytes.slice(0, length);
}
