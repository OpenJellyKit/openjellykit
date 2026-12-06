'use client';

import { effectOutputName, halftoneFile, imageFacts } from '@/engines/pixel-effects';
import { FileConverterShell } from '@/shells';
import { halftoneOptionsOf, SUFFIX } from './logic';
import { fields } from './options';
import { s } from './strings';

async function describe(file: File) {
  const facts = await imageFacts(file);
  return facts.animated
    ? s.dimensionsAnimated(facts.width, facts.height)
    : s.dimensions(facts.width, facts.height);
}

export default function HalftoneEffect() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.action}
      zipName="halftones.zip"
      dropTitle={s.dropImagesHere}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        const result = await halftoneFile(file, halftoneOptionsOf(options), { signal, progress });
        return { name: effectOutputName(file.name, SUFFIX, result.extension), blob: result.blob };
      }}
    />
  );
}
