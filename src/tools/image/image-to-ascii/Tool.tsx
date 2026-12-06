'use client';

import {
  decodeImage,
  releaseCanvas,
  renderToCanvas,
  type DecodedImage,
} from '@/engines/image-canvas';
import { context2d } from '@/lib/files';
import { InspectorShell } from '@/shells';
import { artReadout, makeArt, planGrid } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * The readout is rebuilt on every change of option, so the last picture is kept decoded rather
 * than read again. It is released when another file arrives.
 */
let held: { file: File; image: DecodedImage } | null = null;

async function imageFor(file: File, signal: AbortSignal): Promise<DecodedImage> {
  if (held?.file === file) return held.image;
  held?.image.close();
  held = null;
  // A few hundred characters across need far fewer pixels than a phone's reduced decode holds.
  const image = await decodeImage(file, { signal, allowReduced: true });
  held = { file, image };
  return image;
}

export default function ImageToAscii() {
  return (
    <InspectorShell
      fields={fields}
      source="file"
      file={{ title: s.dropAnImage }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ file }, options, { signal, progress }) => {
        if (!file) return { sections: [] };
        progress(null, s.opening);
        const image = await imageFor(file, signal);
        signal.throwIfAborted();
        const grid = planGrid(image.width, image.height, options.columns);
        const canvas = renderToCanvas(image.bitmap, {
          width: grid.columns * grid.sample,
          height: grid.rows * grid.sample,
          fit: 'stretch',
        });
        try {
          const { data, width, height } = context2d(canvas).getImageData(
            0,
            0,
            canvas.width,
            canvas.height,
          );
          return artReadout(
            makeArt(data, width, height, grid, options),
            options.style,
            image.animated,
          );
        } finally {
          releaseCanvas(canvas);
        }
      }}
    />
  );
}
