'use client';

import { decodeBitmap, maxCanvasPixels } from '@/engines/image-canvas';
import { drawFrame, paintSampleScreen, planFrame } from '@/engines/screenshot-frame';
import { VisualShell } from '@/shells';
import { describeFrame, fileName, frameLook, frameOptions, sampleSize } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

function plan(values: Options, source: ImageBitmap | null) {
  return planFrame(source ?? sampleSize(values.frame), frameOptions(values), maxCanvasPixels());
}

export default function BrowserMockup() {
  return (
    <VisualShell
      fields={fields}
      persist="none"
      source={{
        decode: decodeBitmap,
        title: s.chooseScreenshot,
        hint: s.screenshotHint,
        required: false,
      }}
      canvas={{
        size: (values, source) => {
          try {
            return plan(values, source);
          } catch {
            return { width: 1200, height: 800 };
          }
        },
        filename: fileName,
        formats: ['png'],
        alt: describeFrame,
        draw: (context, values, { source }) => {
          const framePlan = plan(values, source);
          drawFrame(
            context,
            framePlan,
            frameLook(values),
            source
              ? (target, rect) => target.drawImage(source, rect.x, rect.y, rect.width, rect.height)
              : paintSampleScreen(values.theme),
          );
        },
      }}
    />
  );
}
