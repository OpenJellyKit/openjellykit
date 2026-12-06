import { wrapText } from '@/engines/ledger-document';
import { mmToPoints } from '@/engines/pdf-compose';
import { sheetMarks, type PosterPlan, type Tile } from './logic';
import { s } from './strings';

/** Which picture to supply: the whole image for the assembly page, or one sheet's slice. */
export type SliceRequest = { kind: 'guide' } | { kind: 'tile'; index: number };

export type WriteHooks = {
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
};

const LABEL_SIZE = 7;

/** The label printed under the picture on one sheet. */
export function tileLabel(plan: PosterPlan, tile: Tile): string {
  return s.sheetLabel(
    tile.code,
    tile.row + 1,
    tile.code.replace(/\d+$/, ''),
    tile.row * plan.columns + tile.column + 1,
    plan.columns * plan.rows,
  );
}

/**
 * Writes the poster PDF. `slice` supplies each picture as JPEG bytes, one at a time, so only one
 * slice is held at once and each page embeds only its own part of the image.
 */
export async function writePosterPdf(
  plan: PosterPlan,
  guide: boolean,
  slice: (request: SliceRequest) => Promise<Uint8Array>,
  hooks: WriteHooks = {},
): Promise<Uint8Array> {
  const {
    PDFDocument,
    StandardFonts,
    clip,
    endPath,
    popGraphicsState,
    pushGraphicsState,
    rectangle,
    rgb,
  } = await import('pdf-lib');
  hooks.signal?.throwIfAborted();
  const doc = await PDFDocument.create();
  doc.setTitle(s.guideTitle);
  doc.setCreator('');
  doc.setProducer('');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const black = rgb(0, 0, 0);
  const grey = rgb(0.45, 0.45, 0.45);
  const total = plan.tiles.length + (guide ? 1 : 0);
  let done = 0;
  const { width: pageWidth, height: pageHeight } = plan.sheet;
  // Points from the top-left, as the plan measures, to PDF's bottom-left origin.
  const flipY = (top: number, height = 0) => pageHeight - top - height;

  if (guide) {
    const page = doc.addPage([pageWidth, pageHeight]);
    const margin = Math.max(plan.margin, mmToPoints(10));
    const textWidth = pageWidth - 2 * margin;
    let top = margin;
    const write = (text: string, size: number, face = font) => {
      const measure = (part: string, at: number) => face.widthOfTextAtSize(part, at);
      for (const line of wrapText(text, textWidth, size, measure)) {
        top += size * 1.25;
        page.drawText(line, { x: margin, y: flipY(top), size, font: face, color: black });
      }
      top += size * 0.5;
    };
    write(s.guideTitle, 14, bold);
    write(
      s.guideSize(
        plan.posterWidth / mmToPoints(10),
        plan.posterHeight / mmToPoints(10),
        plan.columns,
        plan.rows,
      ),
      10,
    );
    write(s.guideStep1, 9);
    write(s.guideStep2, 9);
    write(s.guideStep3, 9);
    top += mmToPoints(4);
    const boxWidth = textWidth;
    const boxHeight = pageHeight - margin - top;
    const fit = Math.min(boxWidth / plan.posterWidth, boxHeight / plan.posterHeight);
    const width = plan.posterWidth * fit;
    const height = plan.posterHeight * fit;
    const left = margin + (boxWidth - width) / 2;
    const image = await doc.embedJpg(await slice({ kind: 'guide' }));
    hooks.signal?.throwIfAborted();
    page.drawImage(image, { x: left, y: flipY(top, height), width, height });
    // Lines where each sheet's left and top edges fall once the poster is assembled.
    const xs = Array.from({ length: plan.columns + 1 }, (_, column) =>
      column === plan.columns ? plan.posterWidth : column * (plan.printable.width - plan.overlap),
    );
    const ys = Array.from({ length: plan.rows + 1 }, (_, row) =>
      row === plan.rows ? plan.posterHeight : row * (plan.printable.height - plan.overlap),
    );
    for (const x of xs) {
      page.drawLine({
        start: { x: left + x * fit, y: flipY(top) },
        end: { x: left + x * fit, y: flipY(top + height) },
        thickness: 0.75,
        color: black,
      });
    }
    for (const y of ys) {
      page.drawLine({
        start: { x: left, y: flipY(top + y * fit) },
        end: { x: left + width, y: flipY(top + y * fit) },
        thickness: 0.75,
        color: black,
      });
    }
    const size = Math.max(5, Math.min(12, ((xs[1] ?? width) * fit) / 5));
    for (const tile of plan.tiles) {
      const x0 = xs[tile.column] ?? 0;
      const x1 = xs[tile.column + 1] ?? plan.posterWidth;
      const y0 = ys[tile.row] ?? 0;
      const y1 = ys[tile.row + 1] ?? plan.posterHeight;
      const textWidthAt = bold.widthOfTextAtSize(tile.code, size);
      const cx = left + ((x0 + x1) / 2) * fit;
      const cy = top + ((y0 + y1) / 2) * fit;
      page.drawRectangle({
        x: cx - textWidthAt / 2 - 2,
        y: flipY(cy + size * 0.6),
        width: textWidthAt + 4,
        height: size * 1.2,
        color: rgb(1, 1, 1),
        opacity: 0.85,
      });
      page.drawText(tile.code, {
        x: cx - textWidthAt / 2,
        y: flipY(cy + size * 0.35),
        size,
        font: bold,
        color: black,
      });
    }
    done += 1;
    hooks.onProgress?.(done, total);
  }

  for (const [index, tile] of plan.tiles.entries()) {
    const page = doc.addPage([pageWidth, pageHeight]);
    const image = await doc.embedJpg(await slice({ kind: 'tile', index }));
    hooks.signal?.throwIfAborted();
    const { area, draw } = tile;
    // Whole pixels cover a little more than the sheet's share; the clip keeps them inside it.
    page.pushOperators(
      pushGraphicsState(),
      rectangle(area.x, flipY(area.y, area.height), area.width, area.height),
      clip(),
      endPath(),
    );
    page.drawImage(image, {
      x: draw.x,
      y: flipY(draw.y, draw.height),
      width: draw.width,
      height: draw.height,
    });
    page.pushOperators(popGraphicsState());
    for (const mark of sheetMarks(plan, tile)) {
      page.drawLine({
        start: { x: mark.x1, y: flipY(mark.y1) },
        end: { x: mark.x2, y: flipY(mark.y2) },
        thickness: mark.kind === 'cut' ? 0.5 : 0.75,
        color: mark.kind === 'cut' ? black : grey,
        ...(mark.kind === 'join' ? { dashArray: [1.5, 1.5] } : {}),
      });
    }
    if (plan.labels) {
      page.drawText(tileLabel(plan, tile), {
        x: area.x + mmToPoints(2),
        y: flipY(area.y + area.height + plan.margin / 2 + LABEL_SIZE * 0.35),
        size: LABEL_SIZE,
        font,
        color: grey,
      });
    }
    done += 1;
    hooks.onProgress?.(done, total);
  }
  hooks.signal?.throwIfAborted();
  return doc.save();
}
