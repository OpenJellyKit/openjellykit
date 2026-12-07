'use client';

import { ToolError } from '@/lib/errors';
import { canvasToBlob, readText, releaseCanvas } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { useWritableFormat, WritableFormatNotice } from '@/ui/image-formats';
import {
  backgroundOf,
  describeSize,
  encoderQuality,
  formatOf,
  outputName,
  PREFERRED,
  prepareSvg,
  TYPE_OF,
} from './logic';
import { fields } from './options';
import { drawSvg, isTaintError } from './render';
import { s } from './strings';

export default function SvgToPng() {
  const format = useWritableFormat(fields, 'format', TYPE_OF, PREFERRED);
  // A moment on a first visit, while the browser is asked which formats it writes.
  if (!format.fields) return null;
  return (
    <div className="flex flex-col gap-4">
      <WritableFormatNotice format={format} />
      <FileConverterShell
        fields={format.fields}
        thumbnails
        actionLabel={s.action}
        zipName="svg-images.zip"
        dropTitle={s.dropTitle}
        dropHint={s.dropHint}
        describe={async (file) => {
          try {
            return describeSize(await readText(file));
          } catch {
            return undefined;
          }
        }}
        convert={async (file, options, { signal, progress }) => {
          progress(null, s.reading);
          const text = await readText(file);
          signal.throwIfAborted();
          const prepared = prepareSvg(text, options);
          progress(0.3, s.drawing(prepared.width, prepared.height));
          const canvas = await drawSvg(
            prepared.markup,
            prepared.width,
            prepared.height,
            backgroundOf(options),
            signal,
          );
          let blob: Blob;
          try {
            progress(0.7, s.encoding);
            blob = await canvasToBlob(canvas, formatOf(options).mime, encoderQuality(options));
          } catch (error) {
            if (isTaintError(error)) throw new ToolError(s.tainted, { cause: error });
            throw error;
          } finally {
            releaseCanvas(canvas);
          }
          return { name: outputName(file.name, options), blob };
        }}
      />
    </div>
  );
}
