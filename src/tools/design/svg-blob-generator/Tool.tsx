'use client';

import { VisualShell } from '@/shells';
import { blobPath, blobSvg, settingsOf } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SvgBlobGenerator() {
  return (
    <VisualShell
      fields={fields}
      canvas={{
        size: (values) => {
          const { size } = settingsOf(values);
          return { width: size, height: size };
        },
        filename: 'blob',
        alt: (values) => s.alt(settingsOf(values).points),
        draw: (context, values, { width, height }) => {
          context.clearRect(0, 0, width, height);
          const path = new Path2D(blobPath(values));
          if (values.style === 'outline') {
            context.strokeStyle = values.color;
            context.lineWidth = settingsOf(values).strokeWidth;
            context.lineJoin = 'round';
            context.stroke(path);
            return;
          }
          if (values.style === 'gradient') {
            const gradient = context.createLinearGradient(0, 0, width, height);
            gradient.addColorStop(0, values.color);
            gradient.addColorStop(1, values.color2);
            context.fillStyle = gradient;
          } else {
            context.fillStyle = values.color;
          }
          context.fill(path);
        },
      }}
      code={(values) => [
        { label: s.svg, text: blobSvg(values), filename: 'blob.svg' },
        { label: s.pathData, text: blobPath(values) },
      ]}
      exports={(values) => [
        {
          label: s.downloadSvg,
          filename: 'blob.svg',
          mime: 'image/svg+xml',
          build: () => blobSvg(values),
        },
      ]}
    />
  );
}
