const ELLIPSIS = '…';

/** User-perceived characters, so an emoji or an accented letter is never cut in half. */
export function graphemes(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(segmenter.segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

/**
 * The longest start of `text` that fits `maxWidth`, with an ellipsis when it had to be cut.
 * `measure` returns the drawn width of a string (a canvas context's `measureText` in practice).
 * Returns an empty string when not even the ellipsis fits.
 */
export function fitText(text: string, maxWidth: number, measure: (text: string) => number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean || !(maxWidth > 0)) return '';
  if (measure(clean) <= maxWidth) return clean;
  if (measure(ELLIPSIS) > maxWidth) return '';
  const parts = graphemes(clean);
  let low = 0;
  let high = parts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (measure(parts.slice(0, middle).join('').trimEnd() + ELLIPSIS) <= maxWidth) low = middle;
    else high = middle - 1;
  }
  return parts.slice(0, low).join('').trimEnd() + ELLIPSIS;
}
