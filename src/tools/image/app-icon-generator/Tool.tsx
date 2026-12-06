'use client';

import { decodeImage, oneAtATime } from '@/engines/image-canvas';
import { zipFiles } from '@/lib/download';
import { FileConverterShell } from '@/shells';
import { masterSize, planIcons, textFile, zipName } from './logic';
import { fields } from './options';
import { renderIcons } from './render';
import { s } from './strings';

/*
 * Icons are at most 1024 px, so a phone that opens a very large photo at a reduced size (Chrome on
 * Android) still has more than enough pixels: such a decode is accepted, and the real size shown.
 */
const DECODE = { allowReduced: true } as const;

const describe = oneAtATime(async (file: File) => {
  const image = await decodeImage(file, DECODE);
  const { width, height } = image.reducedFrom ?? image;
  try {
    return Math.min(width, height) < 1024
      ? s.smallSource(width, height)
      : s.dimensions(width, height);
  } finally {
    image.close();
  }
});

export default function AppIconGenerator() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.makeIcons}
      dropTitle={s.dropImage}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        const image = await decodeImage(file, { ...DECODE, signal });
        try {
          const plan = planIcons(options);
          const icons = await renderIcons(
            image.bitmap,
            plan,
            options,
            masterSize(plan),
            signal,
            (done, total) => progress((done / total) * 0.9, s.drawing(done, total)),
          );
          progress(0.95, s.zipping);
          const blob = await zipFiles([...icons, ...plan.texts.map(textFile)], { signal });
          return { name: zipName(file.name), blob };
        } finally {
          image.close();
        }
      }}
    />
  );
}
