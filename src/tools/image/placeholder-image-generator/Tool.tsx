'use client';

import { VisualShell } from '@/shells';
import {
  checkedSize,
  fileStem,
  canvasFont,
  labelFontSize,
  placeholderLabel,
  placeholderSvg,
  shrinkToWidth,
} from './logic';
import { fields } from './options';
import { s } from './strings';

function safeSize(width: number, height: number) {
  try {
    return checkedSize(width, height);
  } catch {
    return { width: 1, height: 1 };
  }
}

export default function PlaceholderImageGenerator() {
  return (
    <VisualShell
      fields={fields}
      canvas={{
        // `size` must not throw; `draw` reports a bad size in words.
        size: (values) => safeSize(values.width, values.height),
        formats: ['png', 'jpeg', 'webp'],
        filename: (values) => fileStem(Math.round(values.width), Math.round(values.height)),
        alt: (values) => {
          const { width, height } = safeSize(values.width, values.height);
          return s.alt(placeholderLabel(values.label, width, height), width, height);
        },
        draw: (context, values) => {
          const { width, height } = checkedSize(values.width, values.height);
          context.fillStyle = values.background;
          context.fillRect(0, 0, width, height);
          if (values.border) {
            context.strokeStyle = values.textColor;
            context.lineWidth = 1;
            context.strokeRect(0.5, 0.5, width - 1, height - 1);
          }
          const label = placeholderLabel(values.label, width, height);
          let size = labelFontSize(label, width, height, values.textSize);
          context.font = canvasFont(size);
          size = shrinkToWidth(size, context.measureText(label).width, width);
          context.font = canvasFont(size);
          context.fillStyle = values.textColor;
          context.textAlign = 'center';
          context.textBaseline = 'middle';
          context.fillText(label, width / 2, height / 2);
        },
      }}
      code={(values) => {
        try {
          return [{ label: s.svgMarkup, text: placeholderSvg(values) }];
        } catch {
          return [];
        }
      }}
      exports={(values) => [
        {
          label: s.downloadSvg,
          filename: `${fileStem(Math.round(values.width), Math.round(values.height))}.svg`,
          mime: 'image/svg+xml',
          build: () => placeholderSvg(values),
        },
      ]}
    />
  );
}
