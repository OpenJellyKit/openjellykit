import { detectBom, isUtf8, prependBom, type BomEncoding } from '@/engines/byte-order-mark';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/** The encoding whose mark the file starts with, or null. */
export function markOf(bytes: Uint8Array): BomEncoding | null {
  return detectBom(bytes)?.encoding ?? null;
}

/** A short label for the file list: which mark the file carries. */
export function describeMark(bytes: Uint8Array): string {
  const mark = markOf(bytes);
  return mark ? s.hasMark(mark) : s.noMark;
}

/**
 * Removes the mark, whatever its encoding, or adds a UTF-8 one. Everything after the mark is
 * returned byte for byte. A file that would come out unchanged, or mislabelled, is refused.
 */
export function applyMark(bytes: Uint8Array, name: string, options: Options): Uint8Array {
  const bom = detectBom(bytes);
  if (options.mode === 'remove') {
    if (!bom) throw new ToolError(s.nothingToRemove(name));
    return bytes.subarray(bom.length);
  }
  if (bom?.encoding === 'utf-8') throw new ToolError(s.alreadyMarked(name));
  if (bom) throw new ToolError(s.otherEncoding(name, bom.encoding));
  if (!isUtf8(bytes)) throw new ToolError(s.notUtf8(name));
  return prependBom(bytes, 'utf-8');
}
