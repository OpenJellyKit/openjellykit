'use client';

import { VisualShell } from '@/shells';
import { frequencyText, layerCount, waveCss, waveLayers, waveSize, waveSvg } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SvgWaveGenerator() {
  return (
    <VisualShell
      fields={fields}
      canvas={{
        size: (values) => waveSize(values),
        filename: 'wave',
        alt: (values) => s.alt(layerCount(values), frequencyText(values)),
        draw: (context, values, { width, height }) => {
          context.clearRect(0, 0, width, height);
          if (values.fillBackground) {
            context.fillStyle = values.background;
            context.fillRect(0, 0, width, height);
          }
          for (const layer of waveLayers(values)) {
            context.fillStyle = layer.color;
            context.fill(new Path2D(layer.d));
          }
        },
      }}
      code={(values) => [
        { label: s.svg, text: waveSvg(values), filename: 'wave.svg' },
        { label: s.css, text: waveCss(values), filename: 'wave.css' },
      ]}
      exports={(values) => [
        {
          label: s.downloadSvg,
          filename: 'wave.svg',
          mime: 'image/svg+xml',
          build: () => waveSvg(values),
        },
      ]}
    />
  );
}
