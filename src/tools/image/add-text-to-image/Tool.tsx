'use client';

import { checkOutputSize, decodeBitmap, maxCanvasPixels } from '@/engines/image-canvas';
import { canvasMeasure, drawTextLines } from '@/engines/image-text-layer';
import { VisualShell } from '@/shells';
import { fileName, LINE_HEIGHT, planText, textStyle, textSummary } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

function plan(source: ImageBitmap, values: Options) {
  return planText(
    source,
    values,
    canvasMeasure({ family: values.font, bold: values.bold, italic: values.italic }),
  );
}

export default function AddTextToImage() {
  return (
    <VisualShell
      fields={fields}
      // The text is the person's own words: keep it out of the address bar.
      persist="none"
      source={{ decode: decodeBitmap, title: s.chooseAnImage }}
      canvas={{
        size: (values, source) => (source ? plan(source, values) : { width: 1, height: 1 }),
        filename: fileName,
        formats: ['png', 'jpeg', 'webp'],
        alt: (values) => {
          const summary = textSummary(values.text);
          return summary ? s.alt(summary) : s.altEmpty;
        },
        draw: (context, values, { source }) => {
          if (!source) return;
          const layout = plan(source, values);
          checkOutputSize(layout, maxCanvasPixels());
          if (layout.bar) {
            context.fillStyle = values.barColor;
            context.fillRect(0, layout.bar.y, layout.width, layout.bar.height);
          }
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'high';
          context.drawImage(source, 0, layout.imageY);
          const { block } = layout;
          drawTextLines(
            context,
            block.lines,
            layout.box,
            block.fontSize,
            LINE_HEIGHT,
            values.align,
            textStyle(values, block.fontSize),
          );
        },
      }}
    />
  );
}
