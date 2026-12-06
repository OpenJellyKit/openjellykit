'use client';

import { decodeBitmap, drawSmooth } from '@/engines/image-canvas';
import { VisualShell } from '@/shells';
import { placeImage, presetFileName, PRESETS } from './logic';
import { s } from './strings';
import { fields } from './options';

export default function SocialImageResizer() {
  return (
    <VisualShell
      fields={fields}
      persist="none"
      source={{ decode: decodeBitmap, title: s.chooseAnImage }}
      canvas={{
        size: (values) => PRESETS[values.preset],
        filename: (values) => presetFileName(values.preset),
        formats: ['png', 'jpeg', 'webp'],
        alt: (values) => s.yourImageFramedAs(PRESETS[values.preset].label),
        draw: (context, values, { width, height, source }) => {
          context.fillStyle = values.background;
          context.fillRect(0, 0, width, height);
          if (!source) return;
          const rect = placeImage(source, { width, height }, values);
          // Halves a large photo first, so the frame is not aliased in Firefox.
          drawSmooth(context, source, rect.x, rect.y, rect.width, rect.height);
        },
      }}
    />
  );
}
