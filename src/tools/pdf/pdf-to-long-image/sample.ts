/**
 * A four-page sample PDF, written in the browser: a small illustrated reading guide, the kind of
 * document people turn into one long picture to read on a phone.
 */
import { s } from './strings';

export async function samplePdf(): Promise<File> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle(s.sampleTitle);
  const regular = await pdf.embedFont(StandardFonts.TimesRoman);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.12, 0.15, 0.2);
  const water = rgb(0.16, 0.45, 0.55);
  const rock = rgb(0.55, 0.5, 0.44);
  const [width, height] = [420, 595];
  const lines = s.sampleSections.split('\n');
  const total = 1 + lines.length / 2;

  const wrap = (text: string, size: number, room: number): string[] => {
    const out: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && regular.widthOfTextAtSize(next, size) > room) {
        out.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    if (line) out.push(line);
    return out;
  };

  const cover = pdf.addPage([width, height]);
  cover.drawRectangle({ x: 0, y: 0, width, height: 260, color: water });
  cover.drawEllipse({ x: 120, y: 150, xScale: 70, yScale: 34, color: rock });
  cover.drawEllipse({ x: 290, y: 120, xScale: 90, yScale: 40, color: rock });
  cover.drawCircle({ x: 210, y: 210, size: 16, color: rgb(0.85, 0.35, 0.3) });
  wrap(s.sampleTitle, 30, width - 80).forEach((line, index) =>
    cover.drawText(line, { x: 40, y: 480 - index * 38, size: 30, font: bold, color: ink }),
  );

  for (let section = 0; section < lines.length / 2; section += 1) {
    const page = pdf.addPage([width, height]);
    page.drawRectangle({ x: 40, y: 520, width: 40, height: 4, color: water });
    page.drawText(lines[section * 2] ?? '', { x: 40, y: 490, size: 22, font: bold, color: ink });
    wrap(lines[section * 2 + 1] ?? '', 15, width - 80).forEach((line, index) =>
      page.drawText(line, { x: 40, y: 450 - index * 22, size: 15, font: regular, color: ink }),
    );
    page.drawText(s.sampleFooter(section + 2, total), {
      x: width - 70,
      y: 28,
      size: 10,
      font: regular,
      color: water,
    });
  }

  const bytes = await pdf.save();
  return new File([bytes as Uint8Array<ArrayBuffer>], s.sampleName, { type: 'application/pdf' });
}
