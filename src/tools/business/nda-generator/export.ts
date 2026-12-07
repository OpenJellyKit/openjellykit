import { pdfText, wrapText } from '@/engines/ledger-document';
import { ToolError } from '@/lib/errors';
import { pdfProblems, signatureLines, type Agreement } from './agreement';
import type { Options } from './options';
import { s } from './strings';

const PAGE = { letter: [612, 792], a4: [595.28, 841.89] } as const;

/** The agreement as a PDF, in Times, with numbered pages. */
export async function agreementToPdf(
  agreement: Agreement,
  pageSize: Options['pageSize'],
): Promise<Uint8Array> {
  const problems = pdfProblems(agreement);
  if (problems.length > 0) throw new ToolError(s.cannotWritePdf(problems.join(' ')));
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle(agreement.title);
  const regular = await pdf.embedFont(StandardFonts.TimesRoman);
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const [width, height] = PAGE[pageSize];
  const margin = 72;
  const textWidth = width - margin * 2;
  const black = rgb(0.1, 0.1, 0.1);
  let page = pdf.addPage([width, height]);
  let y = height - margin;

  const ensure = (needed: number) => {
    if (y - needed < margin) {
      page = pdf.addPage([width, height]);
      y = height - margin;
    }
  };
  type Font = typeof regular;
  const write = (text: string, options: { font?: Font; size?: number; indent?: number } = {}) => {
    const font = options.font ?? regular;
    const size = options.size ?? 11;
    const indent = options.indent ?? 0;
    const lines = wrapText(text, textWidth - indent, size, (line, at) =>
      font.widthOfTextAtSize(line, at),
    );
    const leading = size * 1.35;
    for (const line of lines) {
      ensure(leading);
      y -= leading;
      page.drawText(line, { x: margin + indent, y, size, font, color: black });
    }
  };
  const gap = (points: number) => {
    y -= points;
  };

  for (const block of agreement.blocks) {
    if (block.kind === 'title') {
      const size = 16;
      const text = pdfText(block.text);
      const titleWidth = bold.widthOfTextAtSize(text, size);
      y -= size;
      page.drawText(text, {
        x: (width - titleWidth) / 2,
        y,
        size,
        font: bold,
        color: black,
      });
      gap(14);
    } else if (block.kind === 'paragraph') {
      write(block.text);
      gap(8);
    } else if (block.kind === 'clause') {
      // Keep a heading with at least two lines of its clause.
      ensure(11 * 1.35 * 3);
      write(`${s.clauseNumber(block.number)} ${block.heading}`, { font: bold });
      gap(2);
      if (block.text) write(block.text);
      block.items?.forEach((item, index) => {
        gap(2);
        write(`${s.itemLetter(index)} ${item}`, { indent: 18 });
      });
      if (block.after) {
        gap(2);
        write(block.after);
      }
      gap(8);
    } else {
      ensure(11 * 1.35 * 6);
      gap(10);
      const [heading = '', ...rest] = signatureLines(block);
      write(heading, { font: bold });
      for (const line of rest) {
        gap(8);
        write(line);
      }
      gap(8);
    }
  }

  const pages = pdf.getPages();
  pages.forEach((each, index) => {
    const label = s.pageNumber(index + 1, pages.length);
    const size = 9;
    each.drawText(label, {
      x: (width - regular.widthOfTextAtSize(label, size)) / 2,
      y: margin / 2,
      size,
      font: regular,
      color: rgb(0.4, 0.4, 0.4),
    });
  });
  return pdf.save();
}

/** The agreement as a Word document. */
export async function agreementToDocx(agreement: Agreement): Promise<Uint8Array> {
  const { AlignmentType, Document, Packer, Paragraph, TextRun } = await import('docx');
  const body = (text: string, extra: { indent?: number; bold?: boolean; after?: number } = {}) =>
    new Paragraph({
      children: [new TextRun({ text, bold: extra.bold })],
      spacing: { after: extra.after ?? 160 },
      indent: extra.indent ? { left: extra.indent } : undefined,
      alignment: AlignmentType.JUSTIFIED,
    });
  const children = agreement.blocks.flatMap((block) => {
    if (block.kind === 'title') {
      return [
        new Paragraph({
          children: [new TextRun({ text: block.text, bold: true, size: 32 })],
          alignment: AlignmentType.CENTER,
          spacing: { after: 320 },
        }),
      ];
    }
    if (block.kind === 'paragraph') return [body(block.text)];
    if (block.kind === 'signature') {
      const [heading = '', ...rest] = signatureLines(block);
      return [
        new Paragraph({
          children: [new TextRun({ text: heading, bold: true })],
          spacing: { before: 360, after: 240 },
          keepNext: true,
        }),
        ...rest.map((line) => body(line, { after: 240 })),
      ];
    }
    return [
      new Paragraph({
        children: [
          new TextRun({ text: `${s.clauseNumber(block.number)} ${block.heading}`, bold: true }),
        ],
        spacing: { before: 120, after: 80 },
        keepNext: true,
      }),
      ...(block.text ? [body(block.text, { after: block.items ? 80 : 160 })] : []),
      ...(block.items ?? []).map((item, index, all) =>
        body(`${s.itemLetter(index)} ${item}`, {
          indent: 360,
          after: index === all.length - 1 && !block.after ? 160 : 60,
        }),
      ),
      ...(block.after ? [body(block.after)] : []),
    ];
  });
  const document = new Document({
    title: agreement.title,
    styles: { default: { document: { run: { font: 'Times New Roman', size: 22 } } } },
    sections: [{ children }],
  });
  return new Uint8Array(await Packer.toArrayBuffer(document));
}
