'use client';

import { bytesToBlob, mimeFromName, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { cleanImage, describeMetadata } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ExifRemover() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.actionLabel}
      zipName="photos-without-metadata.zip"
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      describe={async (file) => describeMetadata(await readBytes(file))}
      convert={async (file, options, { signal }) => {
        const bytes = await readBytes(file);
        signal.throwIfAborted();
        // Same name and format: the file is the same picture, minus what it said about itself.
        return {
          name: file.name,
          blob: bytesToBlob(cleanImage(bytes, options), file.type || mimeFromName(file.name)),
        };
      }}
    />
  );
}
