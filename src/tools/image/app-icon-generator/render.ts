import { encodeCanvas, releaseCanvas } from '@/engines/image-canvas';
import { context2d, createCanvas, type CanvasLike, type OutputFile } from '@/lib/files';
import {
  downscaleSteps,
  opaquePng,
  placePicture,
  type IconImage,
  type IconPlan,
  type Size,
} from './logic';
import type { Options } from './options';

type Drawable = ImageBitmap | CanvasLike;

function smooth(context: ReturnType<typeof context2d>) {
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
}

/** The picture placed on a transparent square, `side` pixels wide, with the given content share. */
function drawMaster(source: ImageBitmap, side: number, content: number, fit: Options['fit']) {
  const rect = placePicture(source, side, content, fit);
  const canvas = createCanvas(side, side);
  const context = context2d(canvas);
  smooth(context);
  // Shrinking a large photo in one step aliases in some browsers, so halve it first.
  let current: Drawable = source;
  let currentSize: Size = source;
  const target = Math.max(rect.width, rect.height);
  const steps = downscaleSteps(Math.max(source.width, source.height), Math.ceil(target));
  for (const step of steps.slice(0, -1)) {
    const ratio = step / Math.max(currentSize.width, currentSize.height);
    const next = createCanvas(
      Math.max(1, Math.round(currentSize.width * ratio)),
      Math.max(1, Math.round(currentSize.height * ratio)),
    );
    const nextContext = context2d(next);
    smooth(nextContext);
    nextContext.drawImage(current, 0, 0, next.width, next.height);
    if (current !== source) releaseCanvas(current as CanvasLike);
    current = next;
    currentSize = { width: next.width, height: next.height };
  }
  context.save();
  context.beginPath();
  context.rect(0, 0, side, side);
  context.clip();
  context.drawImage(current, rect.x, rect.y, rect.width, rect.height);
  context.restore();
  if (current !== source) releaseCanvas(current as CanvasLike);
  return canvas;
}

function drawIcon(master: CanvasLike, image: IconImage, background: string): CanvasLike {
  const { size } = image;
  let current: CanvasLike = master;
  for (const step of downscaleSteps(master.width, size).slice(0, -1)) {
    const next = createCanvas(step, step);
    const nextContext = context2d(next);
    smooth(nextContext);
    nextContext.drawImage(current, 0, 0, step, step);
    if (current !== master) releaseCanvas(current);
    current = next;
  }
  const canvas = createCanvas(size, size);
  const context = context2d(canvas);
  smooth(context);
  if (image.shape === 'circle') {
    context.beginPath();
    context.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    context.clip();
  }
  if (image.opaque) {
    context.fillStyle = background;
    context.fillRect(0, 0, size, size);
  }
  context.drawImage(current, 0, 0, size, size);
  if (current !== master) releaseCanvas(current);
  return canvas;
}

/**
 * Fully opaque icons are written without an alpha channel, which the App Store requires. A round
 * icon keeps its transparent corners.
 */
async function encodeIcon(canvas: CanvasLike, image: IconImage): Promise<Blob> {
  if (!image.opaque || image.shape !== 'square') return encodeCanvas(canvas, { type: 'image/png' });
  const pixels = context2d(canvas).getImageData(0, 0, canvas.width, canvas.height);
  const png = await opaquePng(pixels.data, canvas.width, canvas.height);
  return new Blob([png.buffer as ArrayBuffer], { type: 'image/png' });
}

/** Draws and encodes every image of the plan, from one master per content share. */
export async function renderIcons(
  source: ImageBitmap,
  plan: IconPlan,
  options: Pick<Options, 'fit' | 'background'>,
  masterSide: number,
  signal: AbortSignal,
  onIcon: (done: number, total: number) => void,
): Promise<OutputFile[]> {
  const masters = new Map<number, CanvasLike>();
  const files: OutputFile[] = [];
  try {
    for (const [index, image] of plan.images.entries()) {
      signal.throwIfAborted();
      let master = masters.get(image.content);
      if (!master) {
        master = drawMaster(source, masterSide, image.content, options.fit);
        masters.set(image.content, master);
      }
      const canvas = drawIcon(master, image, options.background);
      try {
        files.push({ name: image.path, blob: await encodeIcon(canvas, image) });
      } finally {
        releaseCanvas(canvas);
      }
      onIcon(index + 1, plan.images.length);
    }
  } finally {
    for (const master of masters.values()) releaseCanvas(master);
  }
  return files;
}
