'use client';

import { formatBytes } from '@/lib/format';
import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import { buildCss, dataUri, describeNoise, noiseSvg, previewStyle, uriBytes } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CssNoiseGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => (
        // The texture is the tool's output, so it is applied as an inline style.
        <div
          role="img"
          aria-label={describeNoise(values)}
          className="h-64 w-full rounded-md shadow-lift sm:h-80"
          style={previewStyle(values)}
        />
      )}
      code={(values) => [
        { label: s.css, text: buildCss(values), filename: 'grain.css' },
        { label: s.uriOnly, text: dataUri(values) },
      ]}
      exports={(values) => [
        {
          label: s.downloadSvg,
          filename: 'grain.svg',
          mime: 'image/svg+xml',
          build: () => noiseSvg(values),
        },
      ]}
      footer={(values) => <Notice tone="info">{s.size(formatBytes(uriBytes(values)))}</Notice>}
    />
  );
}
