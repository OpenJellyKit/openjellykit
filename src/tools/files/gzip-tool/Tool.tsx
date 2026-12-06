'use client';

import { readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import {
  compress,
  compressedName,
  decompress,
  decompressedName,
  isGzip,
  isZlib,
  planFor,
} from './logic';
import { fields } from './options';
import { s } from './strings';

const blobOf = (chunks: Uint8Array[], type: string) =>
  new Blob(chunks as Uint8Array<ArrayBuffer>[], { type });

export default function GzipTool() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      describe={async (file) => {
        const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
        if (isGzip(head)) return s.gzipData;
        return isZlib(head) ? s.zlibData : s.plainData;
      }}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.reading);
        const bytes = await readBytes(file);
        signal.throwIfAborted();
        const plan = planFor(bytes, file.name, options);
        if (plan.direction === 'compress') {
          const chunks = await compress(
            { bytes, name: file.name, lastModified: file.lastModified },
            plan.format,
            options,
            { signal, progress: (fraction) => progress(fraction, s.compressing) },
          );
          const type = plan.format === 'gzip' ? 'application/gzip' : 'application/octet-stream';
          return { name: compressedName(file.name, plan.format), blob: blobOf(chunks, type) };
        }
        const result = await decompress(bytes, plan.format, file.name, {
          signal,
          progress: (fraction) => progress(fraction, s.decompressing),
        });
        return {
          name: decompressedName(file.name, result.storedName),
          blob: blobOf(result.chunks, ''),
        };
      }}
    />
  );
}
