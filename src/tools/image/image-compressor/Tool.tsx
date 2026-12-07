'use client';

import type { CanvasImageType as EncodeType } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { useToolRuntime } from '@/ui';
import { useWritableFormat, WritableFormatNotice } from '@/ui/image-formats';
import type { SaveAs } from './logic';
import { fields } from './options';
import { s } from './strings';

const TYPE_OF: Readonly<Record<SaveAs, EncodeType | null>> = {
  same: null,
  webp: 'image/webp',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

const PREFERRED: readonly SaveAs[] = ['same', 'webp', 'jpeg', 'png'];
const PRESET_PREFERRED: readonly SaveAs[] = ['webp', 'jpeg', 'png', 'same'];

export default function ImageCompressor() {
  const presetFormat = useToolRuntime()?.initialValues?.format !== undefined;
  const format = useWritableFormat(
    fields,
    'format',
    TYPE_OF,
    presetFormat ? PRESET_PREFERRED : PREFERRED,
  );
  // A moment on a first visit, while the browser is asked which formats it writes.
  if (!format.fields) return null;
  return (
    <div className="flex flex-col gap-4">
      <WritableFormatNotice format={format} />
      <FileConverterShell
        fields={format.fields}
        thumbnails
        actionLabel={s.compressImages}
        zipName="compressed-images.zip"
        dropTitle={s.dropImagesHere}
        headline={({ outputs }) => s.compressed(outputs.length)}
        describe={async (file) => {
          const [
            { decodeImage, LARGE_CANVAS_PIXELS, sniffImageType, supportedEncodeTypes },
            { readBytes },
            { describeImage, isAnimated, sameFormatNote },
          ] = await Promise.all([
            import('@/engines/image-canvas'),
            import('@/lib/files'),
            import('./logic'),
          ]);
          const image = await decodeImage(file, {
            allowReduced: true,
            maxPixels: LARGE_CANVAS_PIXELS,
          });
          image.close();
          const bytes = await readBytes(file);
          const note = sameFormatNote(
            sniffImageType(bytes)?.format ?? null,
            await supportedEncodeTypes(),
          );
          return describeImage(
            image.reducedFrom ?? image,
            isAnimated(bytes),
            image.reducedFrom ? image : null,
            note,
          );
        }}
        convert={async (file, options, { signal }) => {
          const [
            {
              assertDecodedCovers,
              decodeImage,
              ENCODE_INFO,
              encodeCanvas,
              LARGE_CANVAS_PIXELS,
              releaseCanvas,
              renderToCanvas,
              sniffBlob,
              supportedEncodeTypes,
            },
            { throwIfAborted },
            { chosenFormat, fitLongestSide, FORMATS, outputName },
          ] = await Promise.all([
            import('@/engines/image-canvas'),
            import('@/lib/errors'),
            import('./logic'),
          ]);
          const target =
            options.format === 'same'
              ? chosenFormat(
                  'same',
                  (await sniffBlob(file))?.format ?? null,
                  await supportedEncodeTypes(),
                )
              : options.format;
          const image = await decodeImage(file, {
            allowReduced: true,
            maxPixels: LARGE_CANVAS_PIXELS,
            signal,
          });
          let canvas = null;
          try {
            const type = FORMATS[target].mime as EncodeType;
            const size = fitLongestSide(image.reducedFrom ?? image, options.maxSide);
            assertDecodedCovers(image, size);
            canvas = renderToCanvas(image.bitmap, {
              width: size.width,
              height: size.height,
              background: ENCODE_INFO[type].alpha ? undefined : options.background,
            });
            throwIfAborted(signal);
            const blob = await encodeCanvas(canvas, { type, quality: options.quality });
            return { name: outputName(file.name, target), blob };
          } finally {
            image.close();
            if (canvas) releaseCanvas(canvas);
          }
        }}
      />
    </div>
  );
}
