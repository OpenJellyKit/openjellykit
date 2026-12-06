import { FONT_STACKS, type Placed, type PictureStyle } from './logic';

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * Paints a laid-out cloud on a canvas of the picture's size, with the same
 * font, size and angle each word's mask was made with.
 */
export function paintCloud(context: Context2D, words: Placed[], style: PictureStyle): void {
  const { width, height } = style;
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, width, height);
  if (style.background) {
    context.fillStyle = style.background;
    context.fillRect(0, 0, width, height);
  }
  context.translate(width / 2, height / 2);
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  const family = FONT_STACKS[style.font];
  const weight = style.bold ? 'bold' : 'normal';
  for (const word of words) {
    context.save();
    context.font = `${weight} ${word.size}px ${family}`;
    context.fillStyle = word.color;
    context.translate(word.x, word.y);
    if (word.rotate) context.rotate((word.rotate * Math.PI) / 180);
    context.fillText(word.text, 0, 0);
    context.restore();
  }
  context.restore();
}
