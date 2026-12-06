/**
 * An invisible text layer: words written in text render mode 3 (neither
 * filled nor stroked), so a page looks exactly as before while readers can
 * search, select and copy the words. This is what makes a scanned page
 * searchable once its words have been recognised.
 *
 * Each word is stretched with horizontal scaling (Tz) so that its advance
 * spans the width it covers on the page, and sized so that the font's height,
 * descender to ascender, matches the height given. Selecting it in a reader
 * then highlights the printed word.
 */
import type { PDFDocument, PDFFont, PDFName, PDFPage } from 'pdf-lib';
import { cleanStampText, isStandardText, nonStandardCharacters } from './text';

export type InvisibleWord = {
  text: string;
  /** Left end of the baseline, in the page's own coordinates (points, y up). */
  x: number;
  y: number;
  /** Counterclockwise, in degrees. A page with a /Rotate entry needs that turn added. */
  angle: number;
  /** The advance the text must span, in points. */
  width: number;
  /** From the lowest descender to the highest ascender, in points. */
  height: number;
};

export type InvisibleReport = {
  /** Words written. */
  written: number;
  /** Words with characters the standard font cannot hold, which were left out. */
  leftOut: number;
  /** Those characters, each once, in order of appearance. */
  characters: string[];
};

/** Horizontal scaling is kept within these percentages, whatever the boxes say. */
export const MIN_STRETCH = 1;
export const MAX_STRETCH = 2000;

/**
 * The text of one word as the standard font can write it, or null when it
 * cannot be written without changing a character. Control characters become
 * spaces and the ends are trimmed; text the standard font lacks is tried
 * again in its compatibility form ("ﬁ" is "fi"), and given up only then.
 */
export function invisibleText(text: string): string | null {
  const cleaned = cleanStampText(text);
  if (cleaned === '') return null;
  if (isStandardText(cleaned)) return cleaned;
  const compatible = cleanStampText(cleaned.normalize('NFKC'));
  return compatible !== '' && isStandardText(compatible) ? compatible : null;
}

/** Font size and horizontal scaling (percent) for text of `advance` at size 1. */
export function fitWord(
  advance: number,
  heightAtOne: number,
  word: Pick<InvisibleWord, 'width' | 'height'>,
): { size: number; stretch: number } | null {
  if (!(advance > 0 && heightAtOne > 0 && word.width > 0 && word.height > 0)) return null;
  const size = word.height / heightAtOne;
  const natural = advance * size;
  const stretch = Math.min(MAX_STRETCH, Math.max(MIN_STRETCH, (word.width / natural) * 100));
  return { size, stretch };
}

const fonts = new WeakMap<PDFDocument, Promise<PDFFont>>();
const isolated = new WeakSet<object>();

function fontOf(document: PDFDocument): Promise<PDFFont> {
  let font = fonts.get(document);
  if (!font) {
    font = import('pdf-lib').then(({ StandardFonts }) =>
      document.embedFont(StandardFonts.Helvetica),
    );
    fonts.set(document, font);
  }
  return font;
}

/**
 * Puts everything already on the page inside a saved graphics state, so a
 * content stream that changes the coordinate system and never restores it
 * cannot move what is drawn after it. Done once per page, however often the
 * page is written to.
 */
export async function isolatePageContent(document: PDFDocument, page: PDFPage): Promise<void> {
  if (isolated.has(page.node)) return;
  const { PDFContentStream, popGraphicsState, pushGraphicsState } = await import('pdf-lib');
  page.node.normalize();
  const start = document.context.register(
    PDFContentStream.of(document.context.obj({}), [pushGraphicsState()]),
  );
  const end = document.context.register(
    PDFContentStream.of(document.context.obj({}), [popGraphicsState()]),
  );
  page.node.wrapContentStreams(start, end);
  isolated.add(page.node);
}

function finite(...values: number[]): boolean {
  return values.every((value) => Number.isFinite(value));
}

/**
 * Writes `words` as invisible text on page `index` (zero-based) of
 * `document`, on top of what is there, in one text object. Words whose
 * numbers are not finite, or that have no width or height, are skipped;
 * words the standard font cannot write are left out and reported, never
 * written with other characters. Helvetica is embedded once per document
 * (a standard font: nothing is added to the file but its name).
 */
export async function writeInvisibleText(
  document: PDFDocument,
  index: number,
  words: readonly InvisibleWord[],
): Promise<InvisibleReport> {
  const report: InvisibleReport = { written: 0, leftOut: 0, characters: [] };
  const seen = new Set<string>();
  const lib = await import('pdf-lib');
  const font = await fontOf(document);
  const heightAtOne = font.heightAtSize(1);
  const page = document.getPage(index);
  const operators = [];
  for (const word of words) {
    if (!finite(word.x, word.y, word.angle, word.width, word.height)) continue;
    const cleaned = invisibleText(word.text);
    if (cleaned === null) {
      const original = cleanStampText(word.text);
      if (original === '') continue;
      report.leftOut += 1;
      for (const character of nonStandardCharacters(original)) {
        if (!seen.has(character)) {
          seen.add(character);
          report.characters.push(character);
        }
      }
      continue;
    }
    // One trailing space is kept: it is how a caller marks the gap to the next word.
    const text = /\s$/u.test(word.text) ? `${cleaned} ` : cleaned;
    const fit = fitWord(advanceOf(font, text), heightAtOne, word);
    if (!fit) continue;
    const radians = (word.angle * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    operators.push(
      lib.setFontAndSize(fontKeyOf(page, font), fit.size),
      lib.setCharacterSqueeze(fit.stretch),
      lib.setTextMatrix(cos, sin, -sin, cos, word.x, word.y),
      lib.showText(font.encodeText(text)),
    );
    report.written += 1;
  }
  if (report.written > 0) {
    await isolatePageContent(document, page);
    page.pushOperators(
      lib.pushGraphicsState(),
      lib.beginText(),
      lib.setTextRenderingMode(lib.TextRenderingMode.Invisible),
      ...operators,
      lib.endText(),
      lib.popGraphicsState(),
    );
  }
  return report;
}

/**
 * The advance of `text` at size 1 as a reader lays it out: glyph widths alone.
 * pdf-lib's own measure adds kerning, which a plain text-showing operator
 * does not apply.
 */
function advanceOf(font: PDFFont, text: string): number {
  let advance = 0;
  for (const character of text) advance += font.widthOfTextAtSize(character, 1);
  return advance;
}

const fontKeys = new WeakMap<object, PDFName>();

/** The name the page's resources give the font, added on first use. */
function fontKeyOf(page: PDFPage, font: PDFFont): PDFName {
  let key = fontKeys.get(page.node);
  if (key === undefined) {
    key = page.node.newFontDictionary(font.name, font.ref);
    fontKeys.set(page.node, key);
  }
  return key;
}
