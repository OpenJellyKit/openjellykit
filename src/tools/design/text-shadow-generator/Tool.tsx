'use client';

import { VisualShell } from '@/shells';
import { buildCss, shadowValue, textShadowLayers } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function TextShadowGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => {
        const text = values.text.trim() || s.sampleWord;
        return (
          // The colors and the shadow are the tool's output, so they are inline styles.
          <div
            role="img"
            aria-label={s.alt(text, s.layerCount(textShadowLayers(values).length))}
            className="flex min-h-72 w-full items-center justify-center overflow-hidden rounded-md p-6 text-center font-bold break-words sm:min-h-80"
            style={{
              background: values.background,
              color: values.textColor,
              fontSize: `min(${values.fontSize}px, 18vw)`,
              lineHeight: 1.1,
              textShadow: shadowValue(values),
            }}
          >
            <span aria-hidden="true" className="max-w-full">
              {text}
            </span>
          </div>
        );
      }}
      code={(values) => [
        { label: 'CSS', text: buildCss(values), filename: 'text-shadow.css' },
        { label: s.shadowValue, text: shadowValue(values) },
      ]}
    />
  );
}
