'use client';

import { useRef, useState } from 'react';
import {
  convertImage,
  decodeImage,
  oneAtATime,
  releaseCanvas,
  renderToCanvas,
  sniffBlob,
  supportedEncodeTypes,
} from '@/engines/image-canvas';
import { context2d } from '@/lib/files';
import { createWorkerClient, transfer } from '@/lib/worker';
import { FileConverterShell, type FileJobContext } from '@/shells';
import { Notice } from '@/ui';
import { useEncodeTypes, useWritableFormat, WritableFormatNotice } from '@/ui/image-formats';
import type { GifWorkerApi } from './gif.worker';
import {
  assertWritable,
  checkGifSource,
  conversionOptions,
  describeSource,
  FORMAT_TYPE,
  gifNotes,
  listFormats,
  listWritable,
  outputFileName,
  unwritable,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const describe = oneAtATime(async (file: File): Promise<string> => {
  const sniffed = await sniffBlob(file);
  try {
    const image = await decodeImage(file);
    image.close();
    return describeSource(sniffed, image);
  } catch {
    return describeSource(sniffed);
  }
});

/** The field's own default (PNG) stays the starting choice: every browser writes it. */
const PREFERRED: readonly string[] = [];

const worker = createWorkerClient<GifWorkerApi>(
  () => new Worker(new URL('./gif.worker.ts', import.meta.url), { type: 'module' }),
);

/** Decodes the first frame upright, reads its pixels and has the worker write the GIF. */
async function toGif(file: File, options: Options, { signal, progress }: FileJobContext) {
  // The GIF writer (gif.ts and the encoder engine, about 3.5 KB gzip) loads with the first GIF:
  // most conversions never need it, and the worker has its own copy.
  const { checkGifSize } = await import('./gif');
  await checkGifSource(file);
  const image = await decodeImage(file, { signal });
  let rgba: Uint8ClampedArray;
  try {
    checkGifSize(image.width, image.height);
    const canvas = renderToCanvas(image.bitmap);
    try {
      rgba = context2d(canvas).getImageData(0, 0, canvas.width, canvas.height).data;
    } finally {
      releaseCanvas(canvas);
    }
  } finally {
    image.close();
  }
  signal.throwIfAborted();
  progress(null, s.encodingGif);
  const { width, height } = image;
  return worker.run(
    (api) =>
      api.encode(transfer(rgba, [rgba.buffer as ArrayBuffer]), width, height, {
        colors: options.colors,
        dither: options.dither,
      }),
    signal,
  );
}

export default function ImageConverter() {
  const supported = useEncodeTypes();
  // Only what this browser writes is offered; a preset's format it cannot write is replaced.
  const format = useWritableFormat(fields, 'format', FORMAT_TYPE, PREFERRED);
  // Notes about GIF results, by file. A run converts the whole queue from the top, so meeting a
  // file already converted in this run means a new run has started: the old notes are dropped.
  const [notes, setNotes] = useState<ReadonlyMap<File, string[]>>(new Map());
  const converted = useRef(new Set<File>());
  // A moment on a first visit, while the browser is asked which formats it writes.
  if (!supported || !format.fields) return null;
  const missing = unwritable(supported);
  const shownNotes = [...notes.values()].flat();

  function record(file: File, fileNotes: string[]) {
    setNotes((current) => {
      const next = new Map(current);
      if (fileNotes.length > 0) next.set(file, fileNotes);
      else next.delete(file);
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {format.replaced ? (
        <WritableFormatNotice format={format} />
      ) : missing.length > 0 ? (
        <Notice tone="info">
          {s.unsupportedNotice(listFormats(missing), listWritable(supported))}
        </Notice>
      ) : null}
      <FileConverterShell
        fields={format.fields}
        thumbnails
        actionLabel={s.convertImages}
        zipName="converted-images.zip"
        dropTitle={s.dropImagesHere}
        dropHint={s.dropHint}
        describe={describe}
        convert={async (file, options, context) => {
          if (converted.current.has(file)) {
            converted.current.clear();
            setNotes(new Map());
          }
          converted.current.add(file);
          record(file, []);
          const name = outputFileName(file.name, options.format);
          if (options.format === 'gif') {
            const { bytes, report } = await toGif(file, options, context);
            const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/gif' });
            record(file, gifNotes(file.name, report, file.size, blob.size));
            return { name, blob };
          }
          assertWritable(options.format, await supportedEncodeTypes());
          const result = await convertImage(file, {
            ...conversionOptions({ ...options, format: options.format }),
            signal: context.signal,
          });
          return { name, blob: result.blob };
        }}
      />
      {shownNotes.length > 0 ? (
        <Notice tone="warn" role="status" title={s.notesTitle}>
          <ul className="list-disc pl-4">
            {[...new Set(shownNotes)].map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
    </div>
  );
}
