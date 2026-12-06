'use client';

import { checkOutputSize, decodeBitmap, maxCanvasPixels } from '@/engines/image-canvas';
import { formatNumber } from '@/lib/format';
import { VisualShell } from '@/shells';
import { FILE_NAME, planFrame, traceRoundedRect } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ImageBorderFrame() {
  return (
    <VisualShell
      fields={fields}
      source={{ decode: decodeBitmap, title: s.chooseAnImage }}
      canvas={{
        size: (values, source) => (source ? planFrame(source, values) : { width: 1, height: 1 }),
        filename: FILE_NAME,
        formats: ['png', 'jpeg', 'webp'],
        alt: (values) => s.alt(formatNumber(values.border, 1), formatNumber(values.space, 1)),
        draw: (context, values, { source }) => {
          if (!source) return;
          const plan = planFrame(source, values);
          checkOutputSize(plan, maxCanvasPixels());
          if (!values.transparent) {
            context.fillStyle = values.background;
            context.fillRect(0, 0, plan.width, plan.height);
          }
          if (plan.fillFrame) {
            context.save();
            if (plan.shadow) {
              context.shadowColor = plan.shadow.color;
              context.shadowBlur = plan.shadow.blur;
              context.shadowOffsetY = plan.shadow.offsetY;
            }
            traceRoundedRect(context, plan.frame, plan.frameRadius);
            context.fillStyle = values.borderColor;
            context.fill();
            context.restore();
          }

          context.save();
          traceRoundedRect(context, plan.photo, plan.photoRadius);
          context.clip();
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'high';
          context.drawImage(source, plan.photo.x, plan.photo.y);
          context.restore();
        },
      }}
    />
  );
}
