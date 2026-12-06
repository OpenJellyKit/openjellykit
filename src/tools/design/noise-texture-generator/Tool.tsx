'use client';

import { VisualShell } from '@/shells';
import { describeNoise, dimensions, renderNoise } from './logic';
import { fields } from './options';

export default function NoiseTextureGenerator() {
  return (
    <VisualShell
      fields={fields}
      canvas={{
        size: (values) => dimensions(values),
        filename: 'noise-texture',
        formats: ['png', 'jpeg'],
        alt: (values) => describeNoise(values),
        draw: (context, values, { width, height }) => {
          const pixels = renderNoise(width, height, values);
          context.putImageData(new ImageData(pixels, width, height), 0, 0);
        },
      }}
    />
  );
}
