'use client';

import { toStyleObject } from '@/engines/css-effects';
import { VisualShell } from '@/shells';
import { buildCss, clipProperties, gradientValue, stopColors } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function GradientTextGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => {
        const text = values.text.trim() || s.sampleWord;
        return (
          // The colors and the gradient are the tool's output, so they are inline styles.
          <div
            role="img"
            aria-label={s.alt(text, stopColors(values).length)}
            className="flex min-h-72 w-full items-center justify-center overflow-hidden rounded-md p-6 text-center sm:min-h-80"
            style={{ background: values.background }}
          >
            <span
              aria-hidden="true"
              className="inline-block max-w-full break-words"
              style={{
                ...toStyleObject(clipProperties(values)),
                fontSize: `min(${values.fontSize}px, 18vw)`,
                fontWeight: Number(values.weight),
                lineHeight: 1.1,
              }}
            >
              {text}
            </span>
          </div>
        );
      }}
      code={(values) => [
        { label: 'CSS', text: buildCss(values), filename: 'gradient-text.css' },
        { label: s.gradientValue, text: gradientValue(values) },
      ]}
    />
  );
}
