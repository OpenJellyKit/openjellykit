'use client';

import { checkOutputSize, decodeBitmap, maxCanvasPixels } from '@/engines/image-canvas';
import { canvasMeasure, drawTextLines } from '@/engines/image-text-layer';
import { code } from '@/lib/strings';
import { VisualShell } from '@/shells';
import { LINE_HEIGHT, memeStyle, planMeme } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function MemeGenerator() {
  return (
    <VisualShell
      fields={fields}
      // The captions are the person's own words: keep them out of the address bar.
      persist="none"
      source={{ decode: decodeBitmap, title: s.chooseAnImage }}
      canvas={{
        size: (_values, source) =>
          source ? { width: source.width, height: source.height } : { width: 1, height: 1 },
        filename: code`meme`,
        formats: ['jpeg', 'png', 'webp'],
        alt: (values) => s.alt(values.top.trim(), values.bottom.trim()),
        draw: (context, values, { source }) => {
          if (!source) return;
          checkOutputSize(source, maxCanvasPixels());
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'high';
          context.drawImage(source, 0, 0);
          const measure = canvasMeasure({ family: values.font, bold: values.font !== 'display' });
          for (const { block, box } of planMeme(source, values, measure)) {
            drawTextLines(
              context,
              block.lines,
              box,
              block.fontSize,
              LINE_HEIGHT,
              'center',
              memeStyle(values, block.fontSize),
            );
          }
        },
      }}
    />
  );
}
