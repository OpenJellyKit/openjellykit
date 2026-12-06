'use client';

import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import { buildMatrix, layoutQr, qrToSvg, scanWarnings } from './logic';
import { s } from './strings';
import { fields } from './options';

/** A blank placeholder size used while the content is empty or invalid. */
function modulesFor(text: string, level: 'L' | 'M' | 'Q' | 'H'): number {
  try {
    return buildMatrix(text, level).size;
  } catch {
    return 21;
  }
}

export default function QrCodeGenerator() {
  return (
    <VisualShell
      fields={fields}
      // A QR code often carries something private (a Wi-Fi password), so its
      // content is deliberately not mirrored into the page address.
      persist="none"
      canvas={{
        size: (values) => {
          const { pixels } = layoutQr(
            modulesFor(values.text, values.errorCorrection),
            values.margin,
            values.size,
          );
          return { width: pixels, height: pixels };
        },
        filename: 'qr-code',
        formats: ['png'],
        alt: (values) => s.qrCodeContaining(values.text.slice(0, 80)),
        draw: (context, values, { width, height }) => {
          context.fillStyle = values.light;
          context.fillRect(0, 0, width, height);
          const matrix = buildMatrix(values.text, values.errorCorrection);
          const { cell } = layoutQr(matrix.size, values.margin, values.size);
          const offset = Math.max(0, Math.round(values.margin)) * cell;
          context.fillStyle = values.dark;
          for (let row = 0; row < matrix.size; row += 1) {
            for (let column = 0; column < matrix.size; column += 1) {
              if (matrix.isDark(row, column))
                context.fillRect(offset + column * cell, offset + row * cell, cell, cell);
            }
          }
        },
      }}
      exports={(values) => [
        {
          label: s.downloadSvg,
          filename: 'qr-code.svg',
          mime: 'image/svg+xml',
          build: () =>
            qrToSvg(buildMatrix(values.text, values.errorCorrection), {
              margin: values.margin,
              dark: values.dark,
              light: values.light,
              pixels: values.size,
            }),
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
