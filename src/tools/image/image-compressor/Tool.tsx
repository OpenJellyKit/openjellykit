'use client';

import {
  assertDecodedCovers,
  decodeImage,
  ENCODE_INFO,
  encodeCanvas,
  LARGE_CANVAS_PIXELS,
  releaseCanvas,
  renderToCanvas,
  sniffBlob,
  sniffImageType,
  supportedEncodeTypes,
  type EncodeType,
} from '@/engines/image-canvas';
import { readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { useToolRuntime } from '@/ui';
import { useWritableFormat, WritableFormatNotice } from '@/ui/image-formats';
import {
  chosenFormat,
  describeImage,
  fitLongestSide,
  FORMATS,
  isAnimated,
  outputName,
  PREFERRED,
  PRESET_PREFERRED,
  sameFormatNote,
  TYPE_OF,
} from './logic';
import { s } from './strings';
import { fields } from './options';

/*
 * The decode is bounded by memory, not by this browser's canvas: a large photo can still be made
 * smaller here. The canvas limit is checked when the result is drawn. A phone may open a very
 * large photo at a reduced size; the real size is what the list shows and what results are
 * measured against.
 */
const DECODE = { allowReduced: true, maxPixels: LARGE_CANVAS_PIXELS } as const;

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
          const image = await decodeImage(file, DECODE);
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
          const target =
            options.format === 'same'
              ? chosenFormat(
                  'same',
                  (await sniffBlob(file))?.format ?? null,
                  await supportedEncodeTypes(),
                )
              : options.format;
          const image = await decodeImage(file, { ...DECODE, signal });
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
            signal.throwIfAborted();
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
