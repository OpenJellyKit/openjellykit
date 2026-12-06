/**
 * A three-page sample PDF, written in the browser: two wide briefing pages and a portrait handout,
 * so the sample also shows a page of another shape being fitted onto its slide.
 */
import { s } from './strings';

export async function samplePdf(): Promise<File> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle(s.sampleTitle);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.13, 0.17, 0.22);
  const sea = rgb(0.18, 0.44, 0.56);
  const sand = rgb(0.95, 0.91, 0.82);

  const footer = (page: ReturnType<typeof pdf.addPage>, number: number) =>
    page.drawText(s.sampleFooter(number), {
      x: page.getWidth() - 70,
      y: 20,
      size: 10,
      font: regular,
      color: sea,
    });

  // A wide title page, the shape of a 16:9 slide.
  const title = pdf.addPage([720, 405]);
  title.drawRectangle({ x: 0, y: 0, width: 720, height: 405, color: sand });
  title.drawRectangle({ x: 0, y: 0, width: 720, height: 120, color: sea });
  title.drawText(s.sampleTitle, { x: 48, y: 250, size: 40, font: bold, color: ink });
  title.drawText(s.sampleSubtitle, { x: 48, y: 210, size: 18, font: regular, color: ink });
  footer(title, 1);

  const plan = pdf.addPage([720, 405]);
  plan.drawText(s.samplePlanTitle, { x: 48, y: 330, size: 30, font: bold, color: sea });
  s.samplePlan.split('\n').forEach((line, index) => {
    const y = 270 - index * 44;
    plan.drawCircle({ x: 58, y: y + 6, size: 5, color: sea });
    plan.drawText(line, { x: 76, y, size: 20, font: regular, color: ink });
  });
  footer(plan, 2);

  // A portrait handout: fitted onto a wide slide and centred.
  const kit = pdf.addPage([612, 792]);
  kit.drawRectangle({ x: 0, y: 712, width: 612, height: 80, color: sea });
  kit.drawText(s.sampleKitTitle, { x: 48, y: 740, size: 26, font: bold, color: rgb(1, 1, 1) });
  s.sampleKit.split('\n').forEach((line, index) => {
    const y = 640 - index * 48;
    kit.drawRectangle({
      x: 48,
      y: y - 4,
      width: 18,
      height: 18,
      borderColor: ink,
      borderWidth: 1.5,
    });
    kit.drawText(line, { x: 80, y, size: 18, font: regular, color: ink });
  });
  footer(kit, 3);

  const bytes = await pdf.save();
  return new File([bytes as Uint8Array<ArrayBuffer>], s.sampleName, { type: 'application/pdf' });
}
