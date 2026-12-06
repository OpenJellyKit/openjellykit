import type { CardGeometry } from './logic';
import { planPdf } from './logic';

/**
 * A print PDF of the card: one page per side, each side's PNG placed over its
 * bleed box, with the trim and bleed boxes set (print shops read these) and
 * hairline crop marks in black outside the bleed.
 */
export async function buildCardPdf(
  sides: readonly Uint8Array[],
  geometry: CardGeometry,
  cropMarks: boolean,
): Promise<Uint8Array> {
  const { PDFDocument, rgb } = await import('pdf-lib');
  const plan = planPdf(geometry, cropMarks);
  const pdf = await PDFDocument.create();
  for (const png of sides) {
    const image = await pdf.embedPng(png);
    const page = pdf.addPage([plan.pageWidth, plan.pageHeight]);
    page.drawImage(image, {
      x: plan.image.x,
      y: plan.image.y,
      width: plan.image.width,
      height: plan.image.height,
    });
    page.setBleedBox(plan.bleedBox.x, plan.bleedBox.y, plan.bleedBox.width, plan.bleedBox.height);
    page.setTrimBox(plan.trimBox.x, plan.trimBox.y, plan.trimBox.width, plan.trimBox.height);
    for (const mark of plan.marks)
      page.drawLine({
        start: { x: mark.x1, y: mark.y1 },
        end: { x: mark.x2, y: mark.y2 },
        thickness: 0.25,
        color: rgb(0, 0, 0),
      });
  }
  // Without object streams the file is plain PDF 1.4 structure, which older
  // print workflows (and PDF/X checks) expect.
  return pdf.save({ useObjectStreams: false });
}
