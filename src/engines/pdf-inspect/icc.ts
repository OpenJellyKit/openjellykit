/**
 * Reads the human-readable name of an ICC profile ("sRGB IEC61966-2.1",
 * "Coated FOGRA39 (ISO 12647-2:2004)") from its `desc` tag. Handles version 2
 * profiles (`desc` type, ASCII) and version 4 ones (`mluc` type, UTF-16).
 */

const MAX_TAGS = 1000;
const MAX_NAME = 256;

function u32(bytes: Uint8Array, at: number): number | null {
  if (at < 0 || at + 4 > bytes.length) return null;
  return (
    (((bytes[at] as number) << 24) |
      ((bytes[at + 1] as number) << 16) |
      ((bytes[at + 2] as number) << 8) |
      (bytes[at + 3] as number)) >>>
    0
  );
}

function tag(bytes: Uint8Array, at: number): string {
  return String.fromCharCode(...bytes.subarray(at, at + 4));
}

function clean(text: string): string | null {
  const trimmed = text.replace(/\u0000+$/g, '').trim();
  return trimmed ? trimmed.slice(0, MAX_NAME) : null;
}

export function iccProfileName(bytes: Uint8Array): string | null {
  if (bytes.length < 132 || tag(bytes, 36) !== 'acsp') return null;
  const count = Math.min(u32(bytes, 128) ?? 0, MAX_TAGS);
  for (let i = 0; i < count; i += 1) {
    const entry = 132 + i * 12;
    if (entry + 12 > bytes.length) break;
    if (tag(bytes, entry) !== 'desc') continue;
    const offset = u32(bytes, entry + 4);
    if (offset === null || offset + 12 > bytes.length) return null;
    const type = tag(bytes, offset);
    if (type === 'desc') {
      const length = Math.min(u32(bytes, offset + 8) ?? 0, MAX_NAME);
      const start = offset + 12;
      if (start + length > bytes.length) return null;
      return clean(String.fromCharCode(...bytes.subarray(start, start + length)));
    }
    if (type === 'mluc') {
      const recordSize = u32(bytes, offset + 12) ?? 0;
      if ((u32(bytes, offset + 8) ?? 0) < 1 || recordSize < 12) return null;
      const length = u32(bytes, offset + 20) ?? 0;
      const start = offset + (u32(bytes, offset + 24) ?? 0);
      if (start + length > bytes.length) return null;
      let text = '';
      for (let at = start; at + 1 < start + Math.min(length, MAX_NAME * 2); at += 2) {
        text += String.fromCharCode(((bytes[at] as number) << 8) | (bytes[at + 1] as number));
      }
      return clean(text);
    }
    return null;
  }
  return null;
}
