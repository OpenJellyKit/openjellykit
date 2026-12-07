'use client';

import { useRef, useState } from 'react';
import type { CanvasImageType as EncodeType } from '@/lib/files';
import type { WorkerClient } from '@/lib/worker';
import { FileConverterShell, type FileJobContext } from '@/shells';
import { Notice } from '@/ui';
import {
  formatLabel,
  useEncodeTypes,
  useWritableFormat,
  WritableFormatNotice,
} from '@/ui/image-formats';
import type { GifWorkerApi } from './gif.worker';
import { fields, type Options } from './options';
import { s } from './strings';

const ENCODE_TYPES: readonly EncodeType[] = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

const FORMAT_TYPE: Readonly<Record<Options['format'], EncodeType | null>> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  gif: null,
};

function joinLabels(labels: readonly string[]): string {
  if (labels.length <= 1) return labels[0] ?? '';
  return s.and(labels.slice(0, -1).join(', '), labels[labels.length - 1] as string);
}

function listFormats(types: readonly EncodeType[]): string {
  return joinLabels(types.map(formatLabel));
}

function listWritable(supported: readonly EncodeType[]): string {
  return joinLabels([...supported.map(formatLabel), s.gif]);
}

function unwritable(supported: readonly EncodeType[]): EncodeType[] {
  return ENCODE_TYPES.filter((type) => !supported.includes(type));
}

let describeChain: Promise<unknown> = Promise.resolve();

function describe(file: File, { signal }: { signal: AbortSignal }): Promise<string | undefined> {
  const next = describeChain.then(async () => {
    if (signal.aborted) return undefined;
    const [{ decodeImage, sniffBlob }, { describeSource }] = await Promise.all([
      import('@/engines/image-canvas'),
      import('./logic'),
    ]);
    if (signal.aborted) return undefined;
    const sniffed = await sniffBlob(file);
    if (signal.aborted) return undefined;
    try {
      const image = await decodeImage(file, { signal });
      image.close();
      return describeSource(sniffed, image);
    } catch {
      if (signal.aborted) return undefined;
      return describeSource(sniffed);
    }
  });
  describeChain = next.catch(() => undefined);
  return next;
}

/** The field's own default (PNG) stays the starting choice: every browser writes it. */
const PREFERRED: readonly string[] = [];

let gifWorker: WorkerClient<GifWorkerApi> | null = null;

async function getGifWorker() {
  const workerLib = await import('@/lib/worker');
  gifWorker ??= workerLib.createWorkerClient<GifWorkerApi>(
    () => new Worker(new URL('./gif.worker.ts', import.meta.url), { type: 'module' }),
  );
  return { worker: gifWorker, transfer: workerLib.transfer };
}

/** Decodes the first frame upright, reads its pixels and has the worker write the GIF. */
async function toGif(file: File, options: Options, { signal, progress }: FileJobContext) {
  // The GIF writer (gif.ts and the encoder engine, about 3.5 KB gzip) loads with the first GIF:
  // most conversions never need it, and the worker has its own copy.
  const [
    { checkGifSize },
    { checkGifSource },
    { decodeImage, releaseCanvas, renderToCanvas },
    { context2d },
    { worker, transfer },
  ] = await Promise.all([
    import('./gif'),
    import('./logic'),
    import('@/engines/image-canvas'),
    import('@/lib/files'),
    getGifWorker(),
  ]);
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
          const { assertWritable, conversionOptions, gifNotes, outputFileName } =
            await import('./logic');
          const name = outputFileName(file.name, options.format);
          if (options.format === 'gif') {
            const { bytes, report } = await toGif(file, options, context);
            const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/gif' });
            record(file, gifNotes(file.name, report, file.size, blob.size));
            return { name, blob };
          }
          const { convertImage, supportedEncodeTypes } = await import('@/engines/image-canvas');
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
