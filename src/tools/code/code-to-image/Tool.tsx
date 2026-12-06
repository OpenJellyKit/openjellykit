'use client';

import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import { fields } from './options';
import { drawCode, lineCountOf, sizeFor, svgFor } from './render';
import { s } from './strings';

function languageLabel(value: string): string {
  return fields.language.options.find((option) => option.value === value)?.label ?? value;
}

export default function CodeToImage() {
  return (
    <VisualShell
      fields={fields}
      // Code is often unreleased or private, so it is not mirrored into the page address.
      persist="none"
      canvas={{
        size: (values) => sizeFor(values),
        draw: (context, values) => drawCode(context, values),
        filename: 'code',
        formats: ['png', 'jpeg', 'webp'],
        alt: (values) => s.alt(languageLabel(values.language), lineCountOf(values)),
      }}
      exports={(values) => [
        {
          label: s.downloadSvg,
          filename: 'code.svg',
          mime: 'image/svg+xml',
          build: () => svgFor(values),
        },
      ]}
      footer={() => <Notice tone="info">{s.fontNote}</Notice>}
    />
  );
}
