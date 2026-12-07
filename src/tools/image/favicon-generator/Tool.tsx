'use client';

import { ImageUp, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  DecodedImage,
  prepareSvgBlob as PrepareSvgBlob,
  renderToCanvas as RenderToCanvas,
} from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import {
  context2d,
  createCanvas,
  releaseCanvas,
  type CanvasLike,
  type OutputFile,
} from '@/lib/files';
import { charCount } from '@/lib/text';
import { VisualShell } from '@/shells';
import { Dropzone, ErrorNotice, IconButton, Notice, useInputLimits, useToolRuntime } from '@/ui';
import {
  centredBaseline,
  centredStart,
  containRect,
  downscaleSteps,
  fitFontSize,
  fontCss,
  hasEmoji,
  htmlTags,
  ICO_SIZES,
  iconLayout,
  iconText,
  manifestJson,
  PNG_FILES,
  PREVIEW_SIZE,
  startingFontSize,
  type IconLayout,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Picture = ImageBitmap | CanvasLike;

function tilePath(context: Context, size: number, tile: NonNullable<IconLayout['tile']>) {
  context.beginPath();
  if (tile.shape === 'circle') {
    context.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    return;
  }
  const r = tile.radius;
  context.moveTo(r, 0);
  context.arcTo(size, 0, size, size, r);
  context.arcTo(size, size, 0, size, r);
  context.arcTo(0, size, 0, 0, r);
  context.arcTo(0, 0, size, 0, r);
  context.closePath();
}

/** Halves a large picture step by step so a tiny icon keeps its detail. */
function shrink(
  source: Picture,
  longest: number,
): { picture: Picture; temporary: CanvasLike | null } {
  let picture: Picture = source;
  let temporary: CanvasLike | null = null;
  const ratio = source.width / source.height;
  try {
    for (const step of downscaleSteps(Math.max(source.width, source.height), longest)) {
      const width = ratio >= 1 ? step : Math.max(1, Math.round(step * ratio));
      const height = ratio >= 1 ? Math.max(1, Math.round(step / ratio)) : step;
      const previous = temporary;
      temporary = null;
      let next: CanvasLike;
      try {
        next = createCanvas(width, height);
        const ctx = context2d(next);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(picture, 0, 0, width, height);
      } finally {
        releaseCanvas(previous);
      }
      temporary = next;
      picture = next;
    }
    const result = { picture, temporary };
    temporary = null;
    return result;
  } finally {
    releaseCanvas(temporary);
  }
}

function paintIcon(
  context: Context,
  size: number,
  values: Options,
  source: ImageBitmap | null,
  opaque = false,
) {
  const layout = iconLayout(size, values, opaque);
  if (layout.tile) {
    context.fillStyle = layout.tile.color;
    tilePath(context, size, layout.tile);
    context.fill();
  }
  const box = layout.content;
  if (values.mode === 'image') {
    if (!source) throw new ToolError(s.needLogo);
    const rect = containRect(source, box);
    const { picture, temporary } = shrink(source, Math.max(rect.width, rect.height));
    try {
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(picture, rect.x, rect.y, rect.width, rect.height);
    } finally {
      releaseCanvas(temporary);
    }
    return;
  }
  const text = iconText(values.text);
  let px = startingFontSize(box.width, charCount(text));
  context.font = fontCss(px, values.font, values.bold);
  const first = context.measureText(text);
  px = fitFontSize(
    px,
    {
      width: first.actualBoundingBoxLeft + first.actualBoundingBoxRight,
      height: first.actualBoundingBoxAscent + first.actualBoundingBoxDescent,
    },
    box,
  );
  context.font = fontCss(px, values.font, values.bold);
  const metrics = context.measureText(text);
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  context.fillStyle = values.textColor;
  context.fillText(
    text,
    centredStart(box, metrics.actualBoundingBoxLeft, metrics.actualBoundingBoxRight),
    centredBaseline(box, metrics.actualBoundingBoxAscent, metrics.actualBoundingBoxDescent),
  );
}

async function renderPng(
  size: number,
  values: Options,
  source: ImageBitmap | null,
  opaque = false,
): Promise<Blob> {
  const { encodeCanvas } = await import('@/engines/image-canvas');
  const canvas = createCanvas(size, size);
  try {
    paintIcon(context2d(canvas), size, values, source, opaque);
    return await encodeCanvas(canvas, { type: 'image/png' });
  } finally {
    releaseCanvas(canvas);
  }
}

async function buildIco(values: Options, source: ImageBitmap | null): Promise<Blob> {
  const { writeIco } = await import('@/engines/ico-file');
  const images = [];
  for (const size of ICO_SIZES) {
    const blob = await renderPng(size, values, source);
    images.push({ width: size, height: size, png: new Uint8Array(await blob.arrayBuffer()) });
  }
  return new Blob([writeIco(images) as Uint8Array<ArrayBuffer>], { type: 'image/x-icon' });
}

async function buildPackage(values: Options, source: ImageBitmap | null): Promise<Blob> {
  const { zipFiles } = await import('@/lib/download');
  const files: OutputFile[] = [{ name: 'favicon.ico', blob: await buildIco(values, source) }];
  for (const file of PNG_FILES) {
    files.push({ name: file.name, blob: await renderPng(file.size, values, source, file.opaque) });
  }
  files.push(
    {
      name: 'site.webmanifest',
      blob: new Blob([manifestJson(values)], { type: 'application/manifest+json' }),
    },
    {
      name: 'favicon-tags.html',
      blob: new Blob([htmlTags(values.themeColor)], { type: 'text/html' }),
    },
  );
  return zipFiles(files);
}

/** An SVG is redrawn at this many pixels on its longest side, so large icons stay sharp. */
const VECTOR_SIDE = 1024;

type Logo = { bitmap: ImageBitmap; name: string; width: number; height: number };

/*
 * Icons are at most 512 px, so a phone that opens a very large photo at a reduced size (Chrome on
 * Android) still has more than enough pixels: such a decode is accepted, and the real size shown.
 */
async function loadLogo(file: File): Promise<Logo> {
  const { decodeImage, prepareSvgBlob, renderToCanvas } = await import('@/engines/image-canvas');
  const decoded = await decodeImage(file, { allowReduced: true });
  const bitmap = await drawableLogo(file, decoded, prepareSvgBlob, renderToCanvas);
  const { width, height } = decoded.reducedFrom ?? bitmap;
  return { bitmap, name: file.name, width, height };
}

async function drawableLogo(
  file: File,
  decoded: DecodedImage,
  prepareSvgBlob: typeof PrepareSvgBlob,
  renderToCanvas: typeof RenderToCanvas,
): Promise<ImageBitmap> {
  const longest = Math.max(decoded.width, decoded.height);
  if (decoded.format !== 'svg' || longest >= VECTOR_SIDE) return decoded.bitmap;
  // A vector drawn from an <img> is rasterised at the size it is drawn, not its own size.
  const scale = VECTOR_SIDE / longest;
  const width = Math.max(1, Math.round(decoded.width * scale));
  const height = Math.max(1, Math.round(decoded.height * scale));
  let url: string | null = null;
  try {
    const blob = await prepareSvgBlob(file, { width, height });
    url = URL.createObjectURL(blob);
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = renderToCanvas(image, { width, height });
    try {
      const bitmap = await createImageBitmap(canvas);
      decoded.close();
      return bitmap;
    } finally {
      releaseCanvas(canvas);
    }
  } catch {
    return decoded.bitmap;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

export default function FaviconGenerator() {
  const runtime = useToolRuntime();
  const { checkFile } = useInputLimits();
  const [logo, setLogo] = useState<Logo | null>(null);
  const [problem, setProblem] = useState<unknown>(null);
  const loadTicket = useRef(0);

  useEffect(() => () => logo?.bitmap.close(), [logo]);
  useEffect(
    () => () => {
      loadTicket.current += 1;
    },
    [],
  );

  async function choose(file: File | undefined) {
    if (!file) return;
    const tooLarge = checkFile(file);
    if (tooLarge) {
      setProblem(tooLarge);
      return;
    }
    const ticket = ++loadTicket.current;
    try {
      const loaded = await loadLogo(file);
      if (ticket !== loadTicket.current) {
        loaded.bitmap.close();
        return;
      }
      setLogo(loaded);
      setProblem(null);
    } catch (error) {
      if (ticket === loadTicket.current) setProblem(error);
    }
  }

  const source = logo?.bitmap ?? null;
  return (
    <div className="flex flex-col gap-4">
      {logo ? (
        <div className="flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2.5">
          <ImageUp aria-hidden="true" className="size-4 shrink-0 text-ink-faint" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink">{logo.name}</p>
            <p className="font-mono text-xs text-ink-faint tabular">
              {s.pixels(logo.width, logo.height)}
            </p>
          </div>
          <IconButton
            label={s.removeLogo}
            icon={<X aria-hidden="true" />}
            onClick={() => {
              loadTicket.current += 1;
              setLogo(null);
            }}
          />
        </div>
      ) : (
        <Dropzone
          accept={runtime?.files?.accept ?? ['image/*']}
          multiple={false}
          compact
          title={s.chooseLogo}
          hint={s.chooseLogoHint}
          onFiles={([file]) => void choose(file)}
        />
      )}
      {problem ? <ErrorNotice error={problem} /> : null}
      <VisualShell
        fields={fields}
        canvas={{
          size: () => ({ width: PREVIEW_SIZE, height: PREVIEW_SIZE }),
          filename: 'favicon-512x512',
          alt: (values) => (values.mode === 'text' ? s.alt(values.text.trim()) : s.altImage),
          draw: (context, values, { width }) => paintIcon(context, width, values, source),
        }}
        exports={(values) => [
          {
            label: s.downloadZip,
            filename: 'favicons.zip',
            build: () => buildPackage(values, source),
          },
          { label: s.downloadIco, filename: 'favicon.ico', build: () => buildIco(values, source) },
        ]}
        code={(values) => [
          { label: s.htmlTags, text: htmlTags(values.themeColor), filename: 'favicon-tags.html' },
          { label: s.manifest, text: manifestJson(values), filename: 'site.webmanifest' },
        ]}
        footer={(values) => (
          <>
            <Notice tone="info">{s.placeFiles}</Notice>
            {values.mode === 'text' && hasEmoji(values.text) ? (
              <Notice tone="info">{s.emojiNote}</Notice>
            ) : null}
          </>
        )}
      />
    </div>
  );
}
