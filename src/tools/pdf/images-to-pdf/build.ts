import { drawImageInBox, embedImage, type ImageBlock } from '@/engines/pdf-compose';
import type { PagePlan } from './logic';

// Kept apart from logic.ts so the page does not load the PDF writer: only the worker does.
/** Draws the planned pages with pdf-lib. Images are embedded once each; JPEGs byte for byte. */
export async function buildImagesPdf(
  images: readonly ImageBlock[],
  plan: readonly PagePlan[],
  onProgress?: (fraction: number) => void,
): Promise<Uint8Array> {
  const { PDFDocument, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } =
    await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const embedded = new Map<number, Awaited<ReturnType<typeof embedImage>>>();
  for (const [index, pagePlan] of plan.entries()) {
    const page = pdf.addPage([pagePlan.width, pagePlan.height]);
    for (const item of pagePlan.items) {
      const block = images[item.image] as ImageBlock;
      let image = embedded.get(item.image);
      if (!image) {
        image = await embedImage(pdf, block);
        embedded.set(item.image, image);
      }
      const orientation = block.format === 'jpeg' ? (block.orientation ?? 1) : 1;
      if (item.clip) {
        page.pushOperators(
          pushGraphicsState(),
          rectangle(item.clip.x, item.clip.y, item.clip.width, item.clip.height),
          clip(),
          endPath(),
        );
      }
      await drawImageInBox(page, image, item, orientation);
      if (item.clip) page.pushOperators(popGraphicsState());
    }
    onProgress?.((index + 1) / plan.length);
  }
  return pdf.save();
}
