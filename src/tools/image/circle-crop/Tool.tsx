'use client';

import { checkOutputSize, decodeBitmap, maxCanvasPixels } from '@/engines/image-canvas';
import { VisualShell } from '@/shells';
import { planCircle, previewSize } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CircleCrop() {
  return (
    <VisualShell
      fields={fields}
      source={{ decode: decodeBitmap, title: s.chooseAnImage }}
      canvas={{
        size: (values, source) => previewSize(source, values),
        filename: 'avatar-circle',
        formats: ['png', 'webp'],
        alt: (values) => s.alt(values.zoom),
        draw: (context, values, { source }) => {
          if (!source) return;
          const plan = planCircle(source, values);
          checkOutputSize({ width: plan.diameter, height: plan.diameter }, maxCanvasPixels());
          const d = plan.diameter;
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'high';
          context.drawImage(source, plan.sx, plan.sy, plan.side, plan.side, 0, 0, d, d);
          // Masking with a filled circle is antialiased in every browser; a clip path is not.
          context.globalCompositeOperation = 'destination-in';
          context.beginPath();
          context.arc(d / 2, d / 2, d / 2, 0, Math.PI * 2);
          context.fill();
          context.globalCompositeOperation = 'source-over';
          if (plan.ring > 0) {
            context.strokeStyle = values.outlineColor;
            context.lineWidth = plan.ring;
            context.beginPath();
            context.arc(d / 2, d / 2, (d - plan.ring) / 2, 0, Math.PI * 2);
            context.stroke();
          }
        },
      }}
    />
  );
}
