'use client';

import { drawQr, layoutQr, qrToSvg } from '@/engines/qr-matrix';
import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import { CARD, cardLayout, fitText, networkMatrix, type Network } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const INK = '#111111';
const SOFT = '#555555';
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

function networkOf(values: Options): Network {
  return {
    ssid: values.ssid,
    security: values.security,
    password: values.password,
    hidden: values.hidden,
  };
}

function modulesFor(values: Options): number {
  try {
    return networkMatrix(networkOf(values), values.errorCorrection).size;
  } catch {
    return 21;
  }
}

function drawCard(context: CanvasRenderingContext2D, values: Options): void {
  const matrix = networkMatrix(networkOf(values), values.errorCorrection);
  const layout = cardLayout(matrix.size);
  const centre = CARD.width / 2;
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  context.fillStyle = INK;
  context.font = `700 72px ${FONT}`;
  context.fillText(s.cardTitle, centre, layout.titleY);
  drawQr(context, matrix, { x: layout.codeX, y: layout.codeY, cell: layout.cell, color: INK });

  let y = layout.textTop;
  const block = (label: string, value: string, font: string) => {
    context.fillStyle = SOFT;
    context.font = `500 30px ${FONT}`;
    context.fillText(label, centre, y);
    y += 58;
    const fitted = fitText(value, layout.textWidth, [52, 44, 36, 30], (text, size) => {
      context.font = `600 ${size}px ${font}`;
      return context.measureText(text).width;
    });
    context.fillStyle = INK;
    context.font = `600 ${fitted.size}px ${font}`;
    for (const line of fitted.lines) {
      context.fillText(line, centre, y);
      y += fitted.size * 1.2;
    }
    y += 34;
  };
  block(s.cardNetwork, values.ssid, FONT);
  if (values.security === 'nopass') {
    context.fillStyle = INK;
    context.font = `600 40px ${FONT}`;
    context.fillText(s.cardOpen, centre, y + 10);
  } else if (values.showPassword) {
    block(s.cardPassword, values.password, MONO);
  }
  context.fillStyle = SOFT;
  context.font = `400 28px ${FONT}`;
  context.fillText(s.cardScan, centre, CARD.height - CARD.padding);
}

export default function WifiQrCode() {
  return (
    <VisualShell
      fields={fields}
      // The password must never reach the address bar or the browser history.
      persist="none"
      canvas={{
        size: (values) => {
          if (values.layout === 'card') return { width: CARD.width, height: CARD.height };
          const { pixels } = layoutQr(modulesFor(values), 4, values.size);
          return { width: pixels, height: pixels };
        },
        filename: (values) => (values.layout === 'card' ? 'wifi-card' : 'wifi-qr-code'),
        formats: ['png', 'jpeg'],
        alt: (values) => (values.ssid ? s.alt(values.ssid) : s.altEmpty),
        draw: (context, values, { width, height }) => {
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, width, height);
          if (values.layout === 'card') {
            drawCard(context, values);
            return;
          }
          const matrix = networkMatrix(networkOf(values), values.errorCorrection);
          const { cell, offset } = layoutQr(matrix.size, 4, values.size);
          drawQr(context, matrix, { x: offset, y: offset, cell, color: INK });
        },
      }}
      exports={(values) => [
        {
          label: s.downloadSvg,
          filename: 'wifi-qr-code.svg',
          mime: 'image/svg+xml',
          build: () =>
            qrToSvg(networkMatrix(networkOf(values), values.errorCorrection), {
              margin: 4,
              pixels: values.size,
            }),
        },
      ]}
      footer={() => <Notice tone="info">{s.privacyNote}</Notice>}
    />
  );
}
