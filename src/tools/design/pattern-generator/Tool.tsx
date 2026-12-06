'use client';

import { VisualShell } from '@/shells';
import { describePattern, drawing, edge, swatchSvg, tileSvg } from './logic';
import { fields } from './options';
import { paintTiles } from './paint';
import { s } from './strings';

export default function PatternGenerator() {
  return (
    <VisualShell
      fields={fields}
      canvas={{
        size: (values) => {
          const side = edge(values);
          return { width: side, height: side };
        },
        filename: (values) => `pattern-${values.kind}`,
        formats: ['png', 'jpeg'],
        alt: (values) => describePattern(values),
        draw: (context, values) => paintTiles(context, drawing(values)),
      }}
      exports={(values) => [
        {
          label: s.downloadSvg,
          filename: `pattern-${values.kind}.svg`,
          mime: 'image/svg+xml',
          build: () => swatchSvg(values),
        },
      ]}
      code={(values) => [{ label: s.tileSvg, text: tileSvg(values), filename: 'tile.svg' }]}
    />
  );
}
