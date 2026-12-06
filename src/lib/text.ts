/** Text measurements used by the text shells' status bars. Pure. */

const encoder = new TextEncoder();

/** UTF-8 size in bytes. */
export function byteLength(text: string): number {
  return encoder.encode(text).length;
}

const CR = 13;
const LF = 10;

function isAscii(code: number): boolean {
  return code < 0x80;
}

let segmenter: Intl.Segmenter | null | undefined;

function clusters(text: string): number {
  if (segmenter === undefined) {
    segmenter =
      typeof Intl !== 'undefined' && 'Segmenter' in Intl
        ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
        : null;
  }
  if (!segmenter) return [...text].length;
  let count = 0;
  for (const _ of segmenter.segment(text)) count += 1;
  return count;
}

/**
 * Characters as a reader counts them (grapheme clusters), so an emoji with a
 * skin tone or a flag is one character, not several code units.
 *
 * Walking a whole text with Intl.Segmenter takes seconds for a few megabytes in
 * some browsers, on the main thread, every time the status bar updates. So only
 * the stretches with non-ASCII in them go to the segmenter. Between two ASCII
 * code units there is always a cluster boundary (Unicode TR29), except inside a
 * CR LF pair, so the rest is counted directly.
 */
export function charCount(text: string): number {
  const length = text.length;
  let count = 0;
  let index = 0;
  while (index < length) {
    const code = text.charCodeAt(index);
    if (isAscii(code)) {
      index += code === CR && text.charCodeAt(index + 1) === LF ? 2 : 1;
      count += 1;
      continue;
    }
    // A combining mark joins the ASCII character before it, so that one is
    // taken back and segmented with the rest, unless it is a line break.
    let start = index;
    const before = index > 0 ? text.charCodeAt(index - 1) : -1;
    if (before >= 0 && isAscii(before) && before !== CR && before !== LF) {
      start -= 1;
      count -= 1;
    }
    // The stretch ends at the first boundary that is certain: two ASCII units
    // in a row that are not CR LF.
    let end = index + 1;
    while (end < length) {
      const previous = text.charCodeAt(end - 1);
      const current = text.charCodeAt(end);
      if (isAscii(previous) && isAscii(current) && !(previous === CR && current === LF)) break;
      end += 1;
    }
    count += clusters(text.slice(start, end));
    index = end;
  }
  return count;
}

export function lineCount(text: string): number {
  if (!text) return 0;
  let count = 1;
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) === 10) count += 1;
  }
  return count;
}

export type TextStats = { chars: number; bytes: number; lines: number };

export function textStats(text: string): TextStats {
  return { chars: charCount(text), bytes: byteLength(text), lines: lineCount(text) };
}
