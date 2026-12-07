import { s } from './strings';

/*
 * Two versions of a short agreement, made here so the tool can be tried
 * without a file: page 1 and page 3 were edited, page 2 was not.
 */

const LEFT = 72;

async function agreement(bodies: string[]): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const headings = [s.sampleHeading1, s.sampleHeading2, s.sampleHeading3];
  const grey = rgb(0.42, 0.45, 0.5);
  bodies.forEach((body, index) => {
    const page = pdf.addPage([612, 792]);
    page.drawText(s.sampleTitle, { x: LEFT, y: 700, size: 22, font: bold });
    page.drawLine({
      start: { x: LEFT, y: 684 },
      end: { x: 540, y: 684 },
      thickness: 1,
      color: grey,
    });
    page.drawText(headings[index] ?? '', { x: LEFT, y: 646, size: 14, font: bold });
    body.split('\n').forEach((line, row) => {
      page.drawText(line, { x: LEFT, y: 612 - row * 26, size: 11, font: regular });
    });
    page.drawText(s.sampleFooter(index + 1, bodies.length), {
      x: LEFT,
      y: 54,
      size: 9,
      font: regular,
      color: grey,
    });
  });
  return pdf.save();
}

const asFile = (bytes: Uint8Array, name: string) =>
  new File([bytes as Uint8Array<ArrayBuffer>], name, { type: 'application/pdf' });

/** The original and the revised sample, in that order. */
export async function samplePair(): Promise<[File, File]> {
  const original = await agreement([s.sampleA1, s.sampleA2, s.sampleA3]);
  const revised = await agreement([s.sampleB1, s.sampleA2, s.sampleB3]);
  return [asFile(original, s.sampleNameA), asFile(revised, s.sampleNameB)];
}
