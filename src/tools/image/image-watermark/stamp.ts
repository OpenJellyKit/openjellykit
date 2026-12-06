import {
  checkOutputSize,
  decodeImage,
  encodeCanvas,
  maxCanvasPixels,
  releaseCanvas,
} from '@/engines/image-canvas';
import {
  canvasMeasure,
  drawTextLines,
  withRotation,
  type Point,
  type Size,
} from '@/engines/image-text-layer';
import { context2d, createCanvas, type CanvasLike } from '@/lib/files';
import {
  LINE_HEIGHT,
  logoStamp,
  outputName,
  outputType,
  sameFormatFallback,
  stampCenters,
  textStamp,
  textStampStyle,
} from './logic';
import type { Options } from './options';
import { s } from './strings';
import { ToolError } from '@/lib/errors';

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Progress = (fraction: number | null, label?: string) => void;

/** Draws every copy of the stamp at full strength; the caller fades the whole layer once. */
function drawStamps(
  context: Context2D,
  image: Size,
  options: Options,
  logo: ImageBitmap | null,
): void {
  const rotate = (centers: Point[], draw: () => void) => {
    for (const center of centers) withRotation(context, center, options.rotation, draw);
  };
  if (options.stamp === 'logo') {
    if (!logo) throw new ToolError(s.noLogo);
    const size = logoStamp(image, logo, options);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    rotate(stampCenters(image, size, options), () =>
      context.drawImage(logo, -size.width / 2, -size.height / 2, size.width, size.height),
    );
    return;
  }
  const measure = canvasMeasure({ family: options.font, bold: options.bold });
  const block = textStamp(image, options, measure);
  const style = textStampStyle(options, block.fontSize);
  const box = { x: -block.width / 2, y: -block.height / 2, width: block.width };
  rotate(stampCenters(image, block, options), () =>
    drawTextLines(context, block.lines, box, block.fontSize, LINE_HEIGHT, 'center', style),
  );
}

/** Decode one image, stamp it and encode it, releasing every bitmap and canvas on the way out. */
export async function watermarkFile(
  file: File,
  options: Options,
  logo: ImageBitmap | null,
  signal: AbortSignal,
  progress: Progress,
): Promise<{ name: string; blob: Blob }> {
  if (options.stamp === 'logo' && !logo) throw new ToolError(s.noLogo);
  progress(0.1, s.decoding);
  const image = await decodeImage(file, { signal });
  const canvases: CanvasLike[] = [];
  try {
    const size = { width: image.width, height: image.height };
    checkOutputSize(size, maxCanvasPixels());
    signal.throwIfAborted();
    progress(0.4, s.drawing);
    const canvas = createCanvas(size.width, size.height);
    canvases.push(canvas);
    const context = context2d(canvas);
    let type = outputType(image.format, options.format);
    if (type === 'image/jpeg') {
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, size.width, size.height);
    }
    context.drawImage(image.bitmap, 0, 0);
    const layer = createCanvas(size.width, size.height);
    canvases.push(layer);
    drawStamps(context2d(layer), size, options, logo);
    context.globalAlpha = Math.min(1, Math.max(0, options.opacity / 100));
    context.drawImage(layer, 0, 0);
    context.globalAlpha = 1;
    signal.throwIfAborted();
    progress(0.7, s.encoding);
    let blob: Blob;
    try {
      blob = await encodeCanvas(canvas, { type, quality: options.quality });
    } catch (error) {
      const fallback = sameFormatFallback(type, options.format);
      if (!fallback || !(error instanceof ToolError)) throw error;
      type = fallback;
      blob = await encodeCanvas(canvas, { type });
    }
    signal.throwIfAborted();
    return { name: outputName(file.name, type), blob };
  } finally {
    image.close();
    for (const canvas of canvases) releaseCanvas(canvas);
  }
}
