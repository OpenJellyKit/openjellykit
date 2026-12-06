'use client';

import {
  decodeImage,
  encodeCanvas,
  oneAtATime,
  releaseCanvas,
  sniffBlob,
  supportedEncodeTypes,
  type DecodedImage,
  type EncodeType,
} from '@/engines/image-canvas';
import { context2d, createCanvas, type CanvasLike, type OutputFile } from '@/lib/files';
import { FileConverterShell, type FileJobContext } from '@/shells';
import {
  guideLayout,
  guideName,
  planSlides,
  QUALITY,
  tileName,
  tilesFor,
  tileType,
  type SlidePlan,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const describe = oneAtATime(async (file: File) => {
  const image = await decodeImage(file);
  image.close();
  return image.animated
    ? s.dimensionsAnimated(image.width, image.height)
    : s.dimensions(image.width, image.height);
});

/** Paints `canvas`, encodes it and frees it, even when encoding fails. */
async function save(
  canvas: CanvasLike,
  paint: (context: ReturnType<typeof context2d>) => void,
  type: EncodeType,
  quality = QUALITY,
): Promise<Blob> {
  try {
    paint(context2d(canvas));
    return await encodeCanvas(canvas, { type, quality });
  } finally {
    releaseCanvas(canvas);
  }
}

async function gridTiles(
  file: File,
  image: DecodedImage,
  options: Options,
  type: EncodeType,
  { signal, progress }: FileJobContext,
): Promise<OutputFile[]> {
  const tiles = tilesFor(image, options);
  const outputs: OutputFile[] = [];
  for (const [index, tile] of tiles.entries()) {
    signal.throwIfAborted();
    progress(index / tiles.length, s.tileOf(index + 1, tiles.length));
    const blob = await save(
      createCanvas(tile.width, tile.height),
      (context) => {
        if (type === 'image/jpeg') {
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, tile.width, tile.height);
        }
        context.drawImage(
          image.bitmap,
          tile.x,
          tile.y,
          tile.width,
          tile.height,
          0,
          0,
          tile.width,
          tile.height,
        );
      },
      type,
    );
    outputs.push({ name: tileName(file.name, index, tiles.length, type), blob });
  }
  return outputs;
}

/** A downscaled view of the whole picture with the cuts drawn on and the cropped part shaded. */
function paintGuide(
  context: ReturnType<typeof context2d>,
  image: DecodedImage,
  plan: SlidePlan,
  options: Options,
) {
  const layout = guideLayout(plan);
  const { strip, picture } = layout;
  context.fillStyle = '#808080';
  context.fillRect(0, 0, layout.width, layout.height);
  context.fillStyle = options.fit === 'pad' ? options.background : '#ffffff';
  context.fillRect(strip.x, strip.y, strip.width, strip.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(image.bitmap, picture.x, picture.y, picture.width, picture.height);
  // Shade what falls outside the slides: the four bands around the strip.
  context.fillStyle = 'rgba(0, 0, 0, 0.6)';
  context.fillRect(0, 0, layout.width, strip.y);
  context.fillRect(0, strip.y + strip.height, layout.width, layout.height);
  context.fillRect(0, strip.y, strip.x, strip.height);
  context.fillRect(strip.x + strip.width, strip.y, layout.width, strip.height);
  const line = Math.max(2, Math.round(layout.width / 600));
  // A light line edged in dark, visible on any picture.
  for (const [color, width] of [
    ['#000000', line * 3],
    ['#ffffff', line],
  ] as const) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.strokeRect(strip.x, strip.y, strip.width, strip.height);
    context.beginPath();
    for (const x of layout.seams) {
      context.moveTo(x, strip.y);
      context.lineTo(x, strip.y + strip.height);
    }
    context.stroke();
  }
  const slideWidth = strip.width / plan.count;
  const size = Math.max(14, Math.round(slideWidth / 8));
  context.font = `bold ${size}px sans-serif`;
  context.textBaseline = 'top';
  context.lineWidth = Math.max(2, size / 8);
  for (let index = 0; index < plan.count; index++) {
    const x = strip.x + index * slideWidth + size / 2;
    const y = strip.y + size / 2;
    context.strokeStyle = '#000000';
    context.strokeText(String(index + 1), x, y);
    context.fillStyle = '#ffffff';
    context.fillText(String(index + 1), x, y);
  }
}

async function carouselSlides(
  file: File,
  image: DecodedImage,
  options: Options,
  type: EncodeType,
  { signal, progress }: FileJobContext,
): Promise<OutputFile[]> {
  const plan = planSlides(image, options);
  const { count, slide, draw } = plan;
  const outputs: OutputFile[] = [];
  for (let index = 0; index < count; index++) {
    signal.throwIfAborted();
    progress(index / (count + 1), s.slideOf(index + 1, count));
    const blob = await save(
      createCanvas(slide.width, slide.height),
      (context) => {
        if (options.fit === 'pad' || type === 'image/jpeg') {
          context.fillStyle = options.fit === 'pad' ? options.background : '#ffffff';
          context.fillRect(0, 0, slide.width, slide.height);
        }
        context.imageSmoothingQuality = 'high';
        // The whole picture, shifted so this slide's part lands on the canvas: every slide samples
        // the same picture at the same places, so the cuts line up exactly.
        context.drawImage(
          image.bitmap,
          draw.x - index * slide.width,
          draw.y,
          draw.width,
          draw.height,
        );
      },
      type,
    );
    outputs.push({ name: tileName(file.name, index, count, type), blob });
  }
  if (options.guide) {
    signal.throwIfAborted();
    progress(count / (count + 1), s.drawingGuide);
    const layout = guideLayout(plan);
    const blob = await save(
      createCanvas(layout.width, layout.height),
      (context) => paintGuide(context, image, plan, options),
      'image/jpeg',
      85,
    );
    outputs.push({ name: guideName(file.name), blob });
  }
  return outputs;
}

export default function ImageSplitter() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.split}
      zipName="tiles.zip"
      dropTitle={s.dropImageHere}
      describe={describe}
      convert={async (file, options, context) => {
        context.progress(null, s.decoding);
        const sniffed = await sniffBlob(file);
        const type = tileType(
          options.format,
          sniffed?.format ?? null,
          await supportedEncodeTypes(),
        );
        const image = await decodeImage(file, { signal: context.signal });
        try {
          return options.mode === 'slides'
            ? await carouselSlides(file, image, options, type, context)
            : await gridTiles(file, image, options, type, context);
        } finally {
          image.close();
        }
      }}
    />
  );
}
