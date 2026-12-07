import { canvasToBlob, context2d, createCanvas, releaseCanvas } from '@/lib/files';
import { code } from '@/lib/strings';
import { layoutBoard, PAGE, type Board } from './logic';
import type { TemplateId } from './options';

// Arial and Liberation Sans have the same widths, so the image wraps like the PDF where either is installed.
const FONT = code`Arial, "Liberation Sans", Helvetica, sans-serif`;
// About 3,500 × 2,500 pixels: sharp when printed on A4, and well inside the canvas size every browser allows.
const SCALE = 300 / 72;

/** The board drawn as a PNG image of an A4 landscape page at 300 pixels per inch. */
export async function boardPng(
  template: TemplateId,
  board: Board,
): Promise<{ blob: Blob; overflowed: number }> {
  const canvas = createCanvas(PAGE.width * SCALE, PAGE.height * SCALE);
  try {
    const context = context2d(canvas);
    const font = (size: number, bold: boolean) => code`${bold ? 'bold ' : ''}${size}px ${FONT}`;
    const layout = layoutBoard(template, board, (text, size, bold) => {
      context.font = font(size, bold);
      return context.measureText(text).width;
    });

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.scale(SCALE, SCALE);
    context.textBaseline = 'alphabetic';
    context.lineWidth = 0.75;
    context.strokeStyle = '#73737f';
    context.fillStyle = '#1a1a1f';
    for (const item of layout.items) {
      if (item.kind === 'rect') context.strokeRect(item.x, item.y, item.width, item.height);
      else if (item.kind === 'dot') {
        context.beginPath();
        context.arc(item.x, item.y, item.r, 0, Math.PI * 2);
        context.fill();
      } else {
        context.font = font(item.size, item.bold);
        context.fillText(item.text, item.x, item.y);
      }
    }
    return { blob: await canvasToBlob(canvas, 'image/png'), overflowed: layout.overflowed };
  } finally {
    releaseCanvas(canvas);
  }
}
