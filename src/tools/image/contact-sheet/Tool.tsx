'use client';

import {
  decodeImage,
  drawSmooth,
  encodeCanvas,
  oneAtATime,
  releaseCanvas,
} from '@/engines/image-canvas';
import { context2d, createCanvas, type CanvasLike, type OutputFile } from '@/lib/files';
import { code } from '@/lib/strings';
import { FileConverterShell } from '@/shells';
import { CAPTION_FONT_PX, fitCaption, pageSpec, sheetName, sheetPlan, thumbRect } from './logic';
import { fields } from './options';
import { s } from './strings';

const PAPER = code`#ffffff`;
const WELL = code`#f1f1f1`;
const INK = code`#2b2b2b`;
const PDF_QUALITY = 88;

/*
 * Each picture becomes a thumbnail, so a phone that opens a very large photo at a reduced size
 * (Chrome on Android) still has more than enough pixels: such a decode is accepted, and the real
 * size shown.
 */
const DECODE = { allowReduced: true } as const;

const describe = oneAtATime(async (file: File) => {
  const image = await decodeImage(file, DECODE);
  image.close();
  const { width, height } = image.reducedFrom ?? image;
  return s.dimensions(width, height);
});

export default function ContactSheet() {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      thumbnails
      actionLabel={s.make}
      dropTitle={s.dropImagesHere}
      dropHint={s.dropHint}
      describe={describe}
      combine={async (files, options, { signal, progress }) => {
        const plan = sheetPlan(files.length, options);
        const spec = pageSpec(options.page);
        const pages: Blob[] = [];
        for (let page = 0; page < plan.pages; page++) {
          let canvas: CanvasLike | null = null;
          try {
            canvas = createCanvas(spec.px.width, spec.px.height);
            const context = context2d(canvas);
            context.fillStyle = PAPER;
            context.fillRect(0, 0, spec.px.width, spec.px.height);
            context.imageSmoothingEnabled = true;
            context.imageSmoothingQuality = 'high';
            context.font = code`${CAPTION_FONT_PX}px system-ui, sans-serif`;
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            for (let index = page * plan.perPage; index < files.length; index++) {
              const cell = plan.cells[index]!;
              if (cell.page !== page) break;
              progress((index / files.length) * 0.9, s.placing(index + 1, files.length));
              const file = files[index]!;
              const image = await decodeImage(file, { ...DECODE, signal });
              try {
                context.fillStyle = WELL;
                const box = cell.thumb;
                context.fillRect(box.x, box.y, box.width, box.height);
                const place = thumbRect(image, box);
                // Halves a large photo first, so the thumbnail is not aliased in Firefox.
                drawSmooth(context, image.bitmap, place.x, place.y, place.width, place.height);
              } finally {
                image.close();
              }
              if (cell.caption) {
                const { x, y, width, height } = cell.caption;
                const text = fitCaption(
                  file.name,
                  width - 8,
                  (candidate) => context.measureText(candidate).width,
                );
                context.fillStyle = INK;
                context.fillText(text, x + width / 2, y + height / 2, width);
              }
            }
            progress(0.9, s.savingPage(page + 1, plan.pages));
            pages.push(
              await encodeCanvas(canvas, {
                type: options.format === 'pdf' ? 'image/jpeg' : 'image/png',
                quality: PDF_QUALITY,
              }),
            );
            signal.throwIfAborted();
          } finally {
            if (canvas) releaseCanvas(canvas);
          }
        }

        if (options.format === 'png') {
          return pages.map((blob, page): OutputFile => ({
            name: sheetName('png', page, pages.length),
            blob,
          }));
        }
        progress(0.95, s.loadingPdf);
        const { PDFDocument } = await import('pdf-lib');
        signal.throwIfAborted();
        const pdf = await PDFDocument.create();
        for (const blob of pages) {
          const jpeg = await pdf.embedJpg(new Uint8Array(await blob.arrayBuffer()));
          const pdfPage = pdf.addPage([spec.pt.width, spec.pt.height]);
          pdfPage.drawImage(jpeg, { x: 0, y: 0, width: spec.pt.width, height: spec.pt.height });
        }
        const bytes = await pdf.save();
        return {
          name: sheetName('pdf', 0, 1),
          blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
        };
      }}
    />
  );
}
