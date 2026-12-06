'use client';

import { drawQr, encodeQr, layoutQr, qrToSvg } from '@/engines/qr-matrix';
import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import { displayName, vcardFile, vcardPayload } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

function modulesFor(values: Options): number {
  try {
    return encodeQr(vcardPayload(values), values.errorCorrection).size;
  } catch {
    return 21;
  }
}

export default function VcardQrCode() {
  return (
    <VisualShell
      fields={fields}
      // Contact details are personal; they are kept out of the address bar and history.
      persist="none"
      canvas={{
        size: (values) => {
          const { pixels } = layoutQr(modulesFor(values), 4, values.size);
          return { width: pixels, height: pixels };
        },
        filename: 'contact-qr-code',
        formats: ['png', 'jpeg'],
        alt: (values) => (displayName(values) ? s.alt(displayName(values)) : s.altEmpty),
        draw: (context, values, { width, height }) => {
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, width, height);
          const matrix = encodeQr(vcardPayload(values), values.errorCorrection);
          const { cell, offset } = layoutQr(matrix.size, 4, values.size);
          drawQr(context, matrix, { x: offset, y: offset, cell, color: '#000000' });
        },
      }}
      exports={(values) => [
        {
          label: s.downloadVcf,
          filename: 'contact.vcf',
          mime: 'text/vcard',
          build: () => vcardFile(values),
        },
        {
          label: s.downloadSvg,
          filename: 'contact-qr-code.svg',
          mime: 'image/svg+xml',
          build: () =>
            qrToSvg(encodeQr(vcardPayload(values), values.errorCorrection), {
              margin: 4,
              pixels: values.size,
            }),
        },
      ]}
      footer={() => <Notice tone="info">{s.densityNote}</Notice>}
    />
  );
}
