'use client';

import { FileConverterShell } from '@/shells';
import { fields } from './options';
import { s } from './strings';

async function describe(file: File) {
  const { imageFacts } = await import('@/engines/pixel-effects');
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
        const [{ whiteBalanceFile }, { effectOutputName }, { balanceOf, KEEP_FORMAT, SUFFIX }] =
          await Promise.all([
            import('@/engines/image-tone'),
            import('@/engines/pixel-effects'),
            import('./logic'),
          ]);
        const result = await whiteBalanceFile(file, balanceOf(options), {
          keepFormat: KEEP_FORMAT,
          signal,
        });
        return { name: effectOutputName(file.name, SUFFIX, result.extension), blob: result.blob };
      }}
    />
  );
}
