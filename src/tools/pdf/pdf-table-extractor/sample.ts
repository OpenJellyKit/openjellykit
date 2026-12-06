import { s } from './strings';

/** "a|b|c" lines to rows of cells. */
function rowsOf(text: string): string[][] {
  return text.split('\n').map((line) => line.split('|'));
}

/**
 * A one-page PDF to try the tool on: an order table ruled as a grid, and a
 * second table below it aligned by whitespace alone, with a heading between.
 * pdf-lib is loaded only when the sample is asked for.
 */
export async function buildSamplePdf(): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([595.28, 841.89]);
  const ink = rgb(0.1, 0.1, 0.1);
  const size = 10;

  page.drawText(s.sampleTitle, { x: 56, y: 780, size: 16, font: bold, color: ink });

  // The ruled grid: column edges, and right-aligned figures in all but the first column.
  const edges = [56, 236, 326, 436, 540];
  const ordered = rowsOf(s.sampleOrders);
  const rowHeight = 20;
  const top = 750;
  ordered.forEach((cells, row) => {
    const baseline = top - row * rowHeight - 14;
    cells.forEach((cell, column) => {
      const face = row === 0 ? bold : font;
      const width = face.widthOfTextAtSize(cell, size);
      const x = column === 0 ? edges[0]! + 5 : edges[column + 1]! - 5 - width;
      page.drawText(cell, { x, y: baseline, size, font: face, color: ink });
    });
  });
  const bottom = top - ordered.length * rowHeight;
  for (let row = 0; row <= ordered.length; row += 1) {
    const y = top - row * rowHeight;
    page.drawLine({
      start: { x: edges[0]!, y },
      end: { x: edges[edges.length - 1]!, y },
      thickness: 0.6,
      color: ink,
    });
  }
  for (const x of edges) {
    page.drawLine({ start: { x, y: top }, end: { x, y: bottom }, thickness: 0.6, color: ink });
  }

  // The unruled table, aligned by whitespace only.
  const headingY = bottom - 50;
  page.drawText(s.sampleSecondTitle, { x: 56, y: headingY, size: 13, font: bold, color: ink });
  const columns = [56, 230, 400];
  rowsOf(s.sampleDeliveries).forEach((cells, row) => {
    const baseline = headingY - 30 - row * 15;
    cells.forEach((cell, column) => {
      const face = row === 0 ? bold : font;
      const width = face.widthOfTextAtSize(cell, size);
      // The last column holds figures, right-aligned on its right edge.
      const x = column === 2 ? columns[2]! + 60 - width : columns[column]!;
      page.drawText(cell, { x, y: baseline, size, font: face, color: ink });
    });
  });
  return pdf.save();
}
