import { releaseCanvas } from '@/engines/image-canvas';
import { canvasToBlob, context2d, createCanvas, type CanvasLike } from '@/lib/files';
import {
  guidesFor,
  mmToPt,
  mmToPx,
  PAPERS,
  photoPixels,
  placeImage,
  sheetLayout,
  specOf,
  type Spec,
} from './logic';
import type { Options } from './options';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Source = ImageBitmap;

const GUIDE = '#e0115f';
const CUT = '#9a9a9a';

/** The photo, filling `width` × `height` from (0, 0) of the context's current transform. */
export function paintPhoto(
  context: Context,
  source: Source,
  options: Options,
  width: number,
  height: number,
): void {
  context.save();
  context.fillStyle = options.background;
  context.fillRect(0, 0, width, height);
  context.beginPath();
  context.rect(0, 0, width, height);
  context.clip();
  const place = placeImage(source, { width, height }, options);
  context.translate(place.x, place.y);
  context.rotate(place.angle);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  const w = source.width * place.scale;
  const h = source.height * place.scale;
  context.drawImage(source, -w / 2, -h / 2, w, h);
  context.restore();
}

/** Chin line, the band the top of the head belongs in, the centre line and any eye band. */
export function paintGuides(context: Context, spec: Spec, width: number): void {
  const g = guidesFor(spec);
  const line = Math.max(2, Math.round(width / 300));
  context.save();
  context.fillStyle = 'rgba(224, 17, 95, 0.18)';
  context.fillRect(0, g.crownTop, width, g.crownBottom - g.crownTop);
  context.strokeStyle = GUIDE;
  context.lineWidth = line;
  context.setLineDash([]);
  for (const y of [g.crownTop, g.crownBottom, g.chin]) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }
  context.setLineDash([line * 4, line * 3]);
  context.beginPath();
  context.moveTo(g.centre, 0);
  context.lineTo(g.centre, g.chin);
  context.stroke();
  if (g.eyes) {
    context.setLineDash([line, line * 2]);
    for (const y of g.eyes) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(width, y);
      context.stroke();
    }
  }
  context.restore();
}

/** One clean photo (no guides) on a canvas of its own, at 300 DPI. */
export function renderPhoto(source: Source, options: Options): CanvasLike {
  const size = photoPixels(specOf(options));
  const canvas = createCanvas(size.width, size.height);
  paintPhoto(context2d(canvas), source, options, size.width, size.height);
  return canvas;
}

/** The print sheet: the photo repeated on white paper, with optional cut lines. */
export function paintSheet(context: Context, source: Source, options: Options): void {
  const spec = specOf(options);
  const sheet = sheetLayout(PAPERS[options.paper], spec);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, mmToPx(sheet.width), mmToPx(sheet.height));
  if (!sheet.cells.length) return;
  const photo = renderPhoto(source, options);
  const w = photo.width;
  const h = photo.height;
  for (const cell of sheet.cells) {
    const x = mmToPx(cell.x);
    const y = mmToPx(cell.y);
    context.drawImage(photo, x, y, w, h);
    if (options.cutLines) {
      context.strokeStyle = CUT;
      context.lineWidth = 1;
      context.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
    }
  }
  releaseCanvas(photo);
}

/** The sheet as a PDF at exact physical size, the photo embedded once as a high-quality JPEG. */
export async function sheetPdf(source: Source, options: Options): Promise<Blob> {
  const spec = specOf(options);
  const sheet = sheetLayout(PAPERS[options.paper], spec);
  const photo = renderPhoto(source, options);
  let jpeg: Uint8Array;
  try {
    jpeg = new Uint8Array(await (await canvasToBlob(photo, 'image/jpeg', 0.95)).arrayBuffer());
  } finally {
    releaseCanvas(photo);
  }
  const { PDFDocument, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([mmToPt(sheet.width), mmToPt(sheet.height)]);
  const image = await pdf.embedJpg(jpeg);
  const pageHeight = mmToPt(sheet.height);
  for (const cell of sheet.cells) {
    const x = mmToPt(cell.x);
    const y = pageHeight - mmToPt(cell.y + spec.height);
    page.drawImage(image, { x, y, width: mmToPt(spec.width), height: mmToPt(spec.height) });
    if (options.cutLines)
      page.drawRectangle({
        x,
        y,
        width: mmToPt(spec.width),
        height: mmToPt(spec.height),
        borderColor: rgb(0.6, 0.6, 0.6),
        borderWidth: 0.25,
      });
  }
  const bytes = await pdf.save();
  return new Blob([bytes.slice().buffer], { type: 'application/pdf' });
}
