'use client';

import { useState } from 'react';
import { decodeBitmap, maxCanvasPixels } from '@/engines/image-canvas';
import {
  canvasMeasure,
  drawTextLines,
  withRotation,
  type FontStyle,
} from '@/engines/image-text-layer';
import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import { CAPTION_LINE_HEIGHT, FILE_NAME, layoutCaption, planInstant } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const fontOf = (values: Options): FontStyle => ({
  family: values.captionFont === 'plain' ? 'sans' : 'handwriting',
});

export default function InstantPhotoFrameMaker() {
  const [scaledNote, setScaledNote] = useState('');
  // The note describes the last photo drawn; a picture the shell has let go of reads 0 × 0.
  const [drawnSource, setDrawnSource] = useState<ImageBitmap | null>(null);

  return (
    <VisualShell
      fields={fields}
      persist="none"
      source={{ decode: decodeBitmap, title: s.choosePhoto }}
      canvas={{
        size: (values, source) =>
          source ? planInstant(source, values, maxCanvasPixels()) : { width: 1, height: 1 },
        filename: FILE_NAME,
        formats: ['png', 'jpeg', 'webp'],
        alt: (values) => (values.caption.trim() ? s.altCaption(values.caption.trim()) : s.alt),
        draw: (context, values, { width, height, source }) => {
          if (!source) return;
          const plan = planInstant(source, values, maxCanvasPixels());
          const framed = plan.shadow !== null || plan.card.tilt !== 0;
          if (framed && values.backdrop === 'color') {
            context.fillStyle = values.backdropColor;
            context.fillRect(0, 0, width, height);
          }
          const { card } = plan;
          withRotation(context, { x: card.centerX, y: card.centerY }, card.tilt, () => {
            context.translate(-card.width / 2, -card.height / 2);
            context.save();
            if (plan.shadow) {
              context.shadowColor = 'rgba(0, 0, 0, 0.35)';
              context.shadowBlur = plan.shadow.blur;
              context.shadowOffsetY = plan.shadow.offsetY;
            }
            context.fillStyle = values.frameColor;
            context.fillRect(0, 0, card.width, card.height);
            context.restore();

            context.imageSmoothingEnabled = true;
            context.imageSmoothingQuality = 'high';
            const { crop, photo } = plan;
            context.drawImage(
              source,
              crop.x,
              crop.y,
              crop.width,
              crop.height,
              photo.x,
              photo.y,
              photo.width,
              photo.height,
            );

            const style = fontOf(values);
            const caption = layoutCaption(values.caption, plan.caption, canvasMeasure(style));
            if (caption) {
              drawTextLines(
                context,
                caption.lines,
                { x: caption.x, y: caption.y, width: plan.caption.width },
                caption.fontSize,
                CAPTION_LINE_HEIGHT,
                'center',
                { ...style, color: values.captionColor },
              );
            }
          });
          setDrawnSource(source);
          setScaledNote(plan.scale < 1 ? s.scaledDown(plan.width, plan.height) : '');
        },
      }}
      footer={() =>
        (drawnSource?.width ?? 0) > 0 && scaledNote ? (
          <Notice role="status">{scaledNote}</Notice>
        ) : null
      }
    />
  );
}
