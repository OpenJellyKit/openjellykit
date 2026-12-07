'use client';

import { canvasToBlob, context2d, createCanvas, readBytes, releaseCanvas } from '@/lib/files';
import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import { measureText, paintSide } from './draw';
import {
  cardGeometry,
  layoutBack,
  layoutFront,
  pixelSize,
  PREVIEW_DPI,
  PRINT_DPI,
  qrPayload,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

async function backLayout(values: Options) {
  if (values.backStyle === 'qr' && qrPayload(values)) {
    const { encodeQr } = await import('@/engines/qr-matrix');
    return layoutBack(values, measureText, encodeQr);
  }
  return layoutBack(values, measureText);
}

async function renderSide(values: Options, side: 'front' | 'back'): Promise<Uint8Array> {
  const geometry = cardGeometry(values);
  const { width, height } = pixelSize(geometry, PRINT_DPI);
  const layout = side === 'front' ? layoutFront(values, measureText) : await backLayout(values);
  const canvas = createCanvas(width, height);
  try {
    paintSide(context2d(canvas), layout.ops, geometry, PRINT_DPI, values.font, false);
    return readBytes(await canvasToBlob(canvas, 'image/png'));
  } finally {
    releaseCanvas(canvas);
  }
}

async function buildPdf(values: Options): Promise<Blob> {
  const sides = [await renderSide(values, 'front')];
  if (values.backStyle !== 'none') sides.push(await renderSide(values, 'back'));
  const { buildCardPdf } = await import('./pdf');
  const bytes = await buildCardPdf(sides, cardGeometry(values), values.cropMarks);
  return new Blob([bytes.slice()], { type: 'application/pdf' });
}

function warningsFor(values: Options): string[] {
  const all = [
    ...layoutFront(values, measureText).warnings,
    ...layoutBack(values, measureText).warnings,
  ];
  return [...new Set(all)];
}

let latestPaint = 0;

export default function BusinessCardMaker() {
  return (
    <VisualShell
      fields={fields}
      // Contact details stay out of the address bar and the browser history.
      persist="none"
      canvas={{
        size: (values) => pixelSize(cardGeometry(values), PREVIEW_DPI),
        filename: (values) => `business-card-${values.side}`,
        formats: ['png', 'jpeg'],
        alt: (values) => {
          const side = values.side === 'front' ? s.front : s.back;
          const name = values.name.trim();
          return name ? s.alt(side, name) : s.altEmpty(side);
        },
        draw: async (context, values) => {
          const ticket = ++latestPaint;
          const layout =
            values.side === 'front' ? layoutFront(values, measureText) : await backLayout(values);
          if (ticket !== latestPaint) return;
          paintSide(
            context,
            layout.ops,
            cardGeometry(values),
            PREVIEW_DPI,
            values.font,
            values.guides,
          );
        },
      }}
      exports={(values) => [
        {
          label: s.downloadPdf,
          filename: 'business-card.pdf',
          mime: 'application/pdf',
          build: () => buildPdf(values),
        },
      ]}
      footer={(values) => (
        <div className="flex flex-col gap-3">
          {warningsFor(values).map((warning) => (
            <Notice key={warning} tone={warning === s.blankBack ? 'info' : 'warn'}>
              {warning}
            </Notice>
          ))}
          <Notice tone="info">{s.printNote(PRINT_DPI)}</Notice>
        </div>
      )}
    />
  );
}
