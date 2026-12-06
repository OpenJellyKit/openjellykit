'use client';

import { whiteBalanceFile } from '@/engines/image-tone';
import { effectOutputName, imageFacts } from '@/engines/pixel-effects';
import { FileConverterShell } from '@/shells';
import { balanceOf, KEEP_FORMAT, SUFFIX } from './logic';
import { fields } from './options';
import { s } from './strings';

async function describe(file: File) {
  const facts = await imageFacts(file);
  return facts.animated
    ? s.dimensionsAnimated(facts.width, facts.height)
    : s.dimensions(facts.width, facts.height);
}

export default function AutoWhiteBalance() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.action}
      zipName="white-balanced-images.zip"
      dropTitle={s.dropImagesHere}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        progress(null);
        const result = await whiteBalanceFile(file, balanceOf(options), {
          keepFormat: KEEP_FORMAT,
          signal,
        });
        return { name: effectOutputName(file.name, SUFFIX, result.extension), blob: result.blob };
      }}
    />
  );
}
