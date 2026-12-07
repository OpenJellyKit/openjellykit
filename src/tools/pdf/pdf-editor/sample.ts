import { s } from './strings';

/*
 * A two-page project brief, made here so the editor can be tried without a
 * file: lines to highlight, a total to cover and retype, a blank to sign off.
 */

const LEFT = 72;
const RIGHT = 540;

/** The sample document as a file, built in the browser with the standard fonts. */
export async function sampleFile(): Promise<File> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const grey = rgb(0.42, 0.45, 0.5);
  const rule = rgb(0.8, 0.82, 0.85);

  type Page = ReturnType<typeof pdf.addPage>;
  const title = (page: Page, text: string, sub?: string) => {
    page.drawText(text, { x: LEFT, y: 708, size: 24, font: bold });
    if (sub) page.drawText(sub, { x: LEFT, y: 686, size: 12, font: regular, color: grey });
    page.drawLine({
      start: { x: LEFT, y: 670 },
      end: { x: RIGHT, y: 670 },
      thickness: 1,
      color: rule,
    });
  };
  const section = (page: Page, top: number, heading: string, body: string) => {
    page.drawText(heading, { x: LEFT, y: top, size: 14, font: bold });
    body.split('\n').forEach((line, row) => {
      page.drawText(line, { x: LEFT, y: top - 26 - row * 20, size: 11, font: regular });
    });
  };
  const footer = (page: Page, number: number) => {
    page.drawText(s.sampleFooter(number, 2), {
      x: LEFT,
      y: 54,
      size: 9,
      font: regular,
      color: grey,
    });
  };

  const first = pdf.addPage([612, 792]);
  title(first, s.sampleTitle, s.sampleSubtitle);
  section(first, 628, s.sampleHeading1, s.sampleBody1);
  section(first, 500, s.sampleHeading2, s.sampleBody2);
  section(first, 350, s.sampleHeading3, s.sampleBody3);
  footer(first, 1);

  const second = pdf.addPage([612, 792]);
  title(second, s.samplePage2Title);
  section(second, 628, s.sampleHeading4, s.sampleBody4);
  section(second, 480, s.sampleHeading5, s.sampleBody5);
  footer(second, 2);

  const bytes = (await pdf.save()) as Uint8Array<ArrayBuffer>;
  return new File([bytes], s.sampleName, { type: 'application/pdf' });
}
