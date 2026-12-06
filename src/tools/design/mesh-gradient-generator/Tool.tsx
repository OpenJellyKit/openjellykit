'use client';

import { VisualShell } from '@/shells';
import { buildCss, describeMesh, gradientValue, points, rgba, sizeOf, STOPS } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function MeshGradientGenerator() {
  return (
    <VisualShell
      fields={fields}
      canvas={{
        size: (values) => sizeOf(values),
        filename: 'mesh-gradient',
        formats: ['png', 'jpeg', 'webp'],
        alt: (values) => describeMesh(values),
        draw: (context, values, { width, height }) => {
          context.fillStyle = rgba(values.background, 1);
          context.fillRect(0, 0, width, height);
          const spread = values.spread / 100;
          for (const point of points(values)) {
            // In a space scaled to the canvas, a circle becomes the same
            // ellipse as CSS's "ellipse N% N%", so the PNG matches the CSS.
            context.setTransform(width, 0, 0, height, 0, 0);
            const gradient = context.createRadialGradient(
              point.x / 100,
              point.y / 100,
              0,
              point.x / 100,
              point.y / 100,
              spread,
            );
            for (const stop of STOPS) gradient.addColorStop(stop.at, rgba(point.color, stop.alpha));
            context.fillStyle = gradient;
            context.fillRect(0, 0, 1, 1);
          }
          context.setTransform(1, 0, 0, 1, 0, 0);
        },
      }}
      code={(values) => [
        { label: s.css, text: buildCss(values), filename: 'mesh-gradient.css' },
        { label: s.gradientOnly, text: gradientValue(values) },
      ]}
    />
  );
}
