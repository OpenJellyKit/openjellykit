import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type LedgerColumn = {
  label: string;
  /** Relative width: the columns share the page width in proportion. */
  width: number;
  /** Right-aligned, for figures. */
  numeric?: boolean;
};

export type LedgerAttachment = {
  kind: 'jpeg' | 'png' | 'pdf';
  bytes: Uint8Array;
  /** The file's name, shown on its page and in error messages. */
  name: string;
};

export type LedgerDocument = {
  pageSize: 'a4' | 'letter';
  title: string;
  subtitle?: string;
  /** Up to two blocks side by side at the top left: who it is from, who it is to. */
  parties: { label: string; lines: string[] }[];
  /** Label and value pairs at the top right: dates, numbers, the currency. */
  facts: { label: string; value: string }[];
  columns: LedgerColumn[];
  rows: string[][];
  /** Lines under the table, right-aligned: subtotals, tax, the total (emphasised). */
  totals: { label: string; value: string; emphasis?: boolean }[];
  notes: { label: string; text: string }[];
  /** Receipts and other documents appended after the report, one image per page or every page of a PDF. */
  attachments: LedgerAttachment[];
};

const PAGE_SIZES = { a4: [595.28, 841.89], letter: [612, 792] } as const;
const MARGIN = 48;
const FOOTER = 28;

// Windows-1252 beyond Latin-1: the only characters outside U+0020–U+007E and
// U+00A0–U+00FF that the standard PDF fonts can draw.
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'.split(''));

function writable(character: string): boolean {
  const point = character.codePointAt(0) ?? 0;
  return (
    (point >= 0x20 && point <= 0x7e) ||
    (point >= 0xa0 && point <= 0xff) ||
    WIN_ANSI_EXTRA.has(character)
  );
}

/** Puts text in the form the PDF will hold: composed accents, tabs as spaces. */
export function pdfText(text: string): string {
  return text.normalize('NFC').replace(/\t/g, ' ');
}

/** The distinct characters in `texts` that the standard PDF fonts cannot draw (line breaks aside). */
export function unwritableCharacters(texts: readonly string[]): string[] {
  const found = new Set<string>();
  for (const text of texts) {
    for (const character of pdfText(text)) {
      if (character !== '\n' && character !== '\r' && !writable(character)) found.add(character);
    }
  }
  return [...found];
}

/** Every text the document would draw, for checking before building it. */
export function documentTexts(doc: LedgerDocument): string[] {
  return [
    doc.title,
    doc.subtitle ?? '',
    ...doc.parties.flatMap((party) => [party.label, ...party.lines]),
    ...doc.facts.flatMap((fact) => [fact.label, fact.value]),
    ...doc.columns.map((column) => column.label),
    ...doc.rows.flat(),
    ...doc.totals.flatMap((total) => [total.label, total.value]),
    ...doc.notes.flatMap((note) => [note.label, note.text]),
    ...doc.attachments.map((attachment) => attachment.name),
  ];
}

/** Throws the ToolError a person sees when the document holds characters the PDF cannot draw. */
export function assertWritable(doc: LedgerDocument): void {
  const bad = unwritableCharacters(documentTexts(doc));
  if (bad.length > 0) {
    throw new ToolError(s.cannotWrite(bad.slice(0, 12).join(' ')), {
      detail: s.cannotWriteDetail,
    });
  }
}

type Measure = (text: string, size: number) => number;

/** Breaks text into lines no wider than `width`: at spaces, inside words only when one is too long. */
export function wrapText(text: string, width: number, size: number, measure: Measure): string[] {
  const lines: string[] = [];
  for (const paragraph of pdfText(text).split(/\r\n|\r|\n/)) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const candidate = line === '' ? word : `${line} ${word}`;
      if (measure(candidate, size) <= width) {
        line = candidate;
        continue;
      }
      if (line !== '') lines.push(line);
      line = '';
      let piece = '';
      for (const character of word) {
        if (piece !== '' && measure(piece + character, size) > width) {
          lines.push(piece);
          piece = character;
        } else piece += character;
      }
      line = piece;
    }
    lines.push(line);
  }
  return lines;
}

function isEncryptedError(error: unknown): boolean {
  return error instanceof Error && /encrypt/i.test(`${error.name} ${error.message}`);
}

/**
 * Lays the document out on A4 or Letter pages with the standard Helvetica
 * fonts: heading, parties and facts, a table that breaks across pages with
 * its header repeated, totals, notes, numbered pages, then the attachments.
 * Runs pdf-lib, which is synchronous inside: call it from a worker.
 */
export async function buildLedgerPdf(doc: LedgerDocument): Promise<Uint8Array> {
  assertWritable(doc);
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle(pdfText(doc.title));
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.1, 0.1, 0.12);
  const soft = rgb(0.38, 0.38, 0.42);
  const rule = rgb(0.82, 0.82, 0.85);
  const [pageWidth, pageHeight] = PAGE_SIZES[doc.pageSize];
  const contentWidth = pageWidth - MARGIN * 2;
  const right = pageWidth - MARGIN;
  const bottom = MARGIN + FOOTER;

  type Font = typeof regular;
  const measureWith =
    (font: Font): Measure =>
    (text, size) =>
      font.widthOfTextAtSize(text, size);

  let page = pdf.addPage([pageWidth, pageHeight]);
  const reportPages = [page];
  let y = pageHeight - MARGIN;

  const text = (value: string, x: number, at: number, size: number, font: Font, color = ink) => {
    if (value !== '') page.drawText(pdfText(value), { x, y: at, size, font, color });
  };
  const textRight = (value: string, x: number, at: number, size: number, font: Font, color = ink) =>
    text(value, x - font.widthOfTextAtSize(pdfText(value), size), at, size, font, color);
  const line = (x1: number, x2: number, at: number, color = rule, thickness = 0.6) =>
    page.drawLine({ start: { x: x1, y: at }, end: { x: x2, y: at }, thickness, color });
  const newPage = () => {
    page = pdf.addPage([pageWidth, pageHeight]);
    reportPages.push(page);
    y = pageHeight - MARGIN;
  };

  // Heading.
  y -= 20;
  text(doc.title, MARGIN, y, 20, bold);
  if (doc.subtitle) {
    y -= 18;
    text(doc.subtitle, MARGIN, y, 11, regular, soft);
  }
  y -= 28;

  // Parties on the left, facts on the right.
  const factsWidth = doc.facts.length > 0 ? contentWidth * 0.4 : 0;
  const partiesWidth = contentWidth - factsWidth - (factsWidth > 0 ? 16 : 0);
  const parties = doc.parties.slice(0, 2);
  const partyWidth = parties.length > 0 ? partiesWidth / parties.length - 8 : 0;
  let blockBottom = y;
  parties.forEach((party, index) => {
    const x = MARGIN + index * (partyWidth + 16);
    let at = y;
    text(party.label.toUpperCase(), x, at, 8, bold, soft);
    at -= 14;
    for (const value of party.lines) {
      for (const wrapped of wrapText(value, partyWidth, 10, measureWith(regular))) {
        text(wrapped, x, at, 10, regular);
        at -= 13;
      }
    }
    blockBottom = Math.min(blockBottom, at);
  });
  if (factsWidth > 0) {
    let at = y;
    const labelX = right - factsWidth;
    for (const fact of doc.facts) {
      text(fact.label, labelX, at, 9, bold, soft);
      const lines = wrapText(fact.value, factsWidth * 0.58, 10, measureWith(regular));
      for (const wrapped of lines) {
        textRight(wrapped, right, at, 10, regular);
        at -= 13;
      }
      at -= 2;
    }
    blockBottom = Math.min(blockBottom, at);
  }
  y = blockBottom - 18;

  // The table.
  const totalWeight = doc.columns.reduce((sum, column) => sum + column.width, 0) || 1;
  const widths = doc.columns.map((column) => (column.width / totalWeight) * contentWidth);
  const starts = widths.map((_, index) =>
    widths.slice(0, index).reduce((sum, width) => sum + width, MARGIN),
  );
  const cellX = (index: number) => {
    const column = doc.columns[index];
    const start = starts[index] ?? MARGIN;
    return column?.numeric ? start + (widths[index] ?? 0) - 4 : start + 4;
  };
  const drawHeader = () => {
    const lines = doc.columns.map((column, index) =>
      wrapText(column.label, (widths[index] ?? 0) - 8, 8.5, measureWith(bold)),
    );
    const height = Math.max(1, ...lines.map((cell) => cell.length)) * 11;
    lines.forEach((cell, index) => {
      cell.forEach((value, row) => {
        const at = y - 9 - row * 11;
        if (doc.columns[index]?.numeric) textRight(value, cellX(index), at, 8.5, bold, soft);
        else text(value, cellX(index), at, 8.5, bold, soft);
      });
    });
    y -= height + 4;
    line(MARGIN, right, y, soft, 0.8);
  };
  drawHeader();
  for (const row of doc.rows) {
    const cells = doc.columns.map((_, index) =>
      wrapText(row[index] ?? '', (widths[index] ?? 0) - 8, 9.5, measureWith(regular)),
    );
    const lineCount = Math.max(1, ...cells.map((cell) => cell.length));
    if (y - (lineCount * 12 + 8) < bottom) {
      newPage();
      drawHeader();
    }
    // A row taller than a whole page carries on below the header of the next.
    let first = 0;
    for (;;) {
      const take = Math.min(lineCount - first, Math.max(1, Math.floor((y - bottom - 8) / 12)));
      cells.forEach((cell, index) => {
        cell.slice(first, first + take).forEach((value, lineIndex) => {
          const at = y - 13 - lineIndex * 12;
          if (doc.columns[index]?.numeric) textRight(value, cellX(index), at, 9.5, regular);
          else text(value, cellX(index), at, 9.5, regular);
        });
      });
      y -= take * 12 + 8;
      first += take;
      if (first >= lineCount) break;
      newPage();
      drawHeader();
    }
    line(MARGIN, right, y);
  }

  // Totals.
  y -= 8;
  const valueRight = right - 4;
  const labelRight = right - Math.max(110, contentWidth * 0.22);
  for (const total of doc.totals) {
    const size = total.emphasis ? 11.5 : 10;
    const height = total.emphasis ? 22 : 16;
    if (y - height < bottom) newPage();
    if (total.emphasis) line(labelRight - 120, right, y - 2, soft, 0.8);
    y -= height;
    const font = total.emphasis ? bold : regular;
    textRight(total.label, labelRight, y + 5, size, font, total.emphasis ? ink : soft);
    textRight(total.value, valueRight, y + 5, size, font);
  }

  // Notes.
  for (const note of doc.notes) {
    if (note.text.trim() === '') continue;
    const lines = wrapText(note.text, contentWidth, 9.5, measureWith(regular));
    y -= 16;
    if (y - 26 < bottom) newPage();
    y -= 10;
    text(note.label.toUpperCase(), MARGIN, y, 8, bold, soft);
    y -= 4;
    for (const value of lines) {
      if (y - 13 < bottom) newPage();
      y -= 13;
      text(value, MARGIN, y, 9.5, regular);
    }
  }

  reportPages.forEach((reportPage, index) => {
    const label = s.pageOf(index + 1, reportPages.length);
    reportPage.drawText(label, {
      x: (pageWidth - regular.widthOfTextAtSize(label, 8)) / 2,
      y: MARGIN / 2,
      size: 8,
      font: regular,
      color: soft,
    });
  });

  // Attachments, each captioned so it can be matched to its line.
  for (const [index, attachment] of doc.attachments.entries()) {
    const caption = pdfText(s.attachmentCaption(index + 1, attachment.name));
    if (attachment.kind === 'pdf') {
      let source;
      try {
        source = await PDFDocument.load(attachment.bytes);
      } catch (cause) {
        if (isEncryptedError(cause)) {
          throw new ToolError(s.encryptedAttachment(attachment.name), {
            detail: s.encryptedAttachmentDetail,
            cause,
          });
        }
        throw new ToolError(s.unreadableAttachment(attachment.name), { cause });
      }
      const copied = await pdf.copyPages(source, source.getPageIndices());
      copied.forEach((copy, pageIndex) => {
        pdf.addPage(copy);
        if (pageIndex > 0) return;
        const { height } = copy.getSize();
        const width = bold.widthOfTextAtSize(caption, 8) + 8;
        copy.drawRectangle({ x: 6, y: height - 18, width, height: 13, color: rgb(1, 1, 1) });
        copy.drawText(caption, { x: 10, y: height - 14, size: 8, font: bold, color: ink });
      });
      continue;
    }
    let image;
    try {
      image =
        attachment.kind === 'jpeg'
          ? await pdf.embedJpg(attachment.bytes)
          : await pdf.embedPng(attachment.bytes);
    } catch (cause) {
      throw new ToolError(s.unreadableImage(attachment.name), { cause });
    }
    page = pdf.addPage([pageWidth, pageHeight]);
    text(caption, MARGIN, pageHeight - MARGIN - 10, 10, bold);
    const boxHeight = pageHeight - MARGIN * 2 - 26;
    const scale = Math.min(contentWidth / image.width, boxHeight / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    page.drawImage(image, {
      x: MARGIN + (contentWidth - width) / 2,
      y: MARGIN + (boxHeight - height),
      width,
      height,
    });
  }

  return pdf.save();
}
