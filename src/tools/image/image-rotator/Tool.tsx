'use client';

import { checkOutputSize, decodeBitmap, maxCanvasPixels } from '@/engines/image-canvas';
import { formatNumber } from '@/lib/format';
import { VisualShell } from '@/shells';
import { backgroundFor, fileName, plan, totalAngle } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ImageRotator() {
  return (
    <VisualShell
      fields={fields}
      source={{ decode: decodeBitmap, title: s.chooseAnImage }}
      canvas={{
        size: (values, source) => (source ? plan(source, values) : { width: 1, height: 1 }),
        filename: fileName,
        formats: ['png', 'jpeg', 'webp'],
        alt: (values) => s.alt(formatNumber(totalAngle(values), 1)),
        draw: (context, values, { source }) => {
          if (!source) return;
          const layout = plan(source, values);
          checkOutputSize(layout, maxCanvasPixels());
          const background = backgroundFor(values);
          if (background) {
            context.fillStyle = background;
            context.fillRect(0, 0, layout.width, layout.height);
          }
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'high';
          context.setTransform(...layout.matrix);
          context.drawImage(source, 0, 0, source.width, source.height);
          context.setTransform(1, 0, 0, 1, 0, 0);
        },
      }}
    />
  );
}
