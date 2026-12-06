/**
 * How many columns of a monospaced font a text takes up. Wide East Asian characters and emoji take
 * two, combining marks and joiners none, everything else one. It is an estimate (fonts disagree on
 * some symbols), but it keeps tables of mixed scripts aligned in an ordinary editor.
 */

const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
const ZERO_WIDTH = /^[\p{M}​-‏⁠﻿︀-️]$/u;

function isWide(code: number): boolean {
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0x303e) ||
    (code >= 0x3041 && code <= 0x33ff) ||
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0xa000 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe4f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x1f300 && code <= 0x1f64f) ||
    (code >= 0x1f900 && code <= 0x1f9ff) ||
    (code >= 0x20000 && code <= 0x3fffd)
  );
}

type Segmenter = { segment(text: string): Iterable<{ segment: string }> };

let segmenter: Segmenter | null | undefined;

function graphemes(text: string): Iterable<string> {
  if (segmenter === undefined) {
    const Ctor = (Intl as { Segmenter?: new (locale?: string, options?: object) => Segmenter })
      .Segmenter;
    segmenter =
      typeof Ctor === 'function' ? new Ctor(undefined, { granularity: 'grapheme' }) : null;
  }
  if (segmenter === null) return Array.from(text);
  const active = segmenter;
  return (function* () {
    for (const part of active.segment(text)) yield part.segment;
  })();
}

function clusterWidth(cluster: string): number {
  let width = 0;
  for (const char of cluster) {
    if (ZERO_WIDTH.test(char)) continue;
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || (code >= 0x7f && code < 0xa0)) continue;
    const w = isWide(code) || PICTOGRAPHIC.test(char) ? 2 : 1;
    // A cluster (an emoji sequence, a letter with its accents) is as wide as its widest part.
    if (w > width) width = w;
  }
  return width;
}

export function displayWidth(text: string): number {
  // Plain ASCII, the common case, needs no segmentation.
  if (/^[\x20-\x7e]*$/.test(text)) return text.length;
  let width = 0;
  for (const cluster of graphemes(text)) width += clusterWidth(cluster);
  return width;
}

export function padEnd(text: string, width: number): string {
  return text + ' '.repeat(Math.max(0, width - displayWidth(text)));
}

export function padStart(text: string, width: number): string {
  return ' '.repeat(Math.max(0, width - displayWidth(text))) + text;
}

export function padCenter(text: string, width: number): string {
  const space = Math.max(0, width - displayWidth(text));
  const left = Math.floor(space / 2);
  return ' '.repeat(left) + text + ' '.repeat(space - left);
}
