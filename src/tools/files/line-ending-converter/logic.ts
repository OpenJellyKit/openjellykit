import { detectBom, UNIT_WIDTH } from '@/engines/byte-order-mark';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/*
 * Line endings are changed on the bytes, never on decoded text, so a file in any
 * ASCII-compatible encoding (UTF-8, Latin-1, Windows-1252, Shift JIS…) comes back
 * exactly as it was apart from its line breaks. UTF-16 and UTF-32 are handled
 * through their byte order mark, which tells the width and order of each code unit.
 */

export type Style = 'lf' | 'crlf' | 'cr';
export type EndingCounts = Record<Style, number>;

const CR = 0x0d;
const LF = 0x0a;
// Zero bytes in this much of an unmarked file mean it is not single-byte text.
const BINARY_SNIFF = 64 * 1024;

type Layout = { start: number; width: 1 | 2 | 4; littleEndian: boolean };

function layoutOf(bytes: Uint8Array, name: string): Layout {
  const bom = detectBom(bytes);
  if (!bom || bom.encoding === 'utf-8') {
    const sniff = bytes.subarray(0, BINARY_SNIFF);
    if (sniff.includes(0)) throw new ToolError(s.looksBinary(name));
    return { start: bom?.length ?? 0, width: 1, littleEndian: true };
  }
  const width = UNIT_WIDTH[bom.encoding];
  if ((bytes.length - bom.length) % width !== 0) throw new ToolError(s.oddLength(name));
  return { start: bom.length, width, littleEndian: bom.encoding.endsWith('le') };
}

function unitAt(bytes: Uint8Array, index: number, layout: Layout): number {
  if (layout.width === 1) return bytes[index] ?? 0;
  let value = 0;
  for (let k = 0; k < layout.width; k++) {
    const byte = bytes[index + (layout.littleEndian ? layout.width - 1 - k : k)] ?? 0;
    value = value * 256 + byte;
  }
  return value;
}

function writeUnit(out: Uint8Array, index: number, unit: number, layout: Layout): void {
  for (let k = 0; k < layout.width; k++) {
    const shift = layout.littleEndian ? k : layout.width - 1 - k;
    out[index + k] = shift === 0 ? unit : 0;
  }
}

function countWith(bytes: Uint8Array, layout: Layout): EndingCounts {
  const counts: EndingCounts = { lf: 0, crlf: 0, cr: 0 };
  const w = layout.width;
  for (let i = layout.start; i < bytes.length; i += w) {
    const unit = unitAt(bytes, i, layout);
    if (unit === LF) counts.lf++;
    else if (unit === CR) {
      if (i + w < bytes.length && unitAt(bytes, i + w, layout) === LF) {
        counts.crlf++;
        i += w;
      } else counts.cr++;
    }
  }
  return counts;
}

/** How many line breaks of each kind the file has. A CR followed by LF counts once, as CRLF. */
export function countEndings(bytes: Uint8Array, name = ''): EndingCounts {
  return countWith(bytes, layoutOf(bytes, name));
}

/** A one-line summary for the file list: the file's line-ending style. */
export function describeEndings(counts: EndingCounts): string {
  const present = (['crlf', 'lf', 'cr'] as const).filter((style) => counts[style] > 0);
  const [only] = present;
  if (!only) return s.noBreaks;
  if (present.length === 1) return s.onlyStyle(only, counts[only]);
  return s.mixedStyles(present.map((style) => s.stylePart(style, counts[style])).join(', '));
}

/**
 * Rewrites every line break (CRLF, LF or lone CR) as the chosen one. Everything else, including a
 * byte order mark, is copied unchanged. A file that already uses only the chosen ending is refused.
 */
export function convertEndings(bytes: Uint8Array, name: string, options: Options): Uint8Array {
  const layout = layoutOf(bytes, name);
  const counts = countWith(bytes, layout);
  const target = options.target;
  const others = (['lf', 'crlf', 'cr'] as const).filter((style) => style !== target);
  const breaks = counts.lf + counts.crlf + counts.cr;
  if (breaks === 0) throw new ToolError(s.noBreaksToChange(name));
  if (others.every((style) => counts[style] === 0))
    throw new ToolError(s.alreadyStyle(name, target));

  const w = layout.width;
  const oldUnits = counts.lf + counts.cr + 2 * counts.crlf;
  const newUnits = (target === 'crlf' ? 2 : 1) * breaks;
  const out = new Uint8Array(bytes.length + (newUnits - oldUnits) * w);
  out.set(bytes.subarray(0, layout.start), 0);

  let o = layout.start;
  let runStart = layout.start;
  const emit = () => {
    if (target !== 'lf') {
      writeUnit(out, o, CR, layout);
      o += w;
    }
    if (target !== 'cr') {
      writeUnit(out, o, LF, layout);
      o += w;
    }
  };
  for (let i = layout.start; i < bytes.length; i += w) {
    const unit = unitAt(bytes, i, layout);
    if (unit !== LF && unit !== CR) continue;
    out.set(bytes.subarray(runStart, i), o);
    o += i - runStart;
    if (unit === CR && i + w < bytes.length && unitAt(bytes, i + w, layout) === LF) i += w;
    emit();
    runStart = i + w;
  }
  out.set(bytes.subarray(runStart), o);
  return out;
}
