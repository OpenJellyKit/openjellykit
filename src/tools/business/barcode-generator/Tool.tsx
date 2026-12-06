'use client';

import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import {
  barcodeToSvg,
  encodeBarcode,
  FORMAT_NAMES,
  layoutBarcode,
  scanWarnings,
  type BarcodeLayout,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

function layoutFor(values: Options): BarcodeLayout {
  return layoutBarcode(encodeBarcode(values.format, values.value), values);
}

export default function BarcodeGenerator() {
  return (
    <VisualShell
      fields={fields}
      canvas={{
        size: (values) => {
          try {
            const { width, height } = layoutFor(values);
            return { width, height };
          } catch {
            // draw() reports what is wrong with the content; this is only a placeholder size.
            return { width: 400, height: 160 };
          }
        },
        filename: (values) => `barcode-${values.format}`,
        formats: ['png'],
        alt: (values) => s.alt(FORMAT_NAMES[values.format], values.value.trim().slice(0, 80)),
        draw: (context, values, { width, height }) => {
          const layout = layoutFor(values);
          context.fillStyle = values.light;
          context.fillRect(0, 0, width, height);
          context.fillStyle = values.dark;
          for (const bar of layout.bars) context.fillRect(bar.x, bar.y, bar.width, bar.height);
          context.font = `${layout.fontSize}px monospace`;
          context.textBaseline = 'alphabetic';
          for (const label of layout.labels) {
            context.textAlign =
              label.anchor === 'start' ? 'left' : label.anchor === 'end' ? 'right' : 'center';
            context.fillText(label.text, label.x, label.y);
          }
        },
      }}
      exports={(values) => [
        {
          label: s.downloadSvg,
          filename: `barcode-${values.format}.svg`,
          mime: 'image/svg+xml',
          build: () => barcodeToSvg(layoutFor(values), values),
        },
      ]}
      footer={(values) =>
        scanWarnings(values).map((warning) => (
          <Notice key={warning} tone="warn">
            {warning}
          </Notice>
        ))
      }
    />
  );
}
