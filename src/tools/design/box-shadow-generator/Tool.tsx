'use client';

import { VisualShell } from '@/shells';
import { buildCss, shadowLayers, shadowValue } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function BoxShadowGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => (
        // The colors and the shadow are the tool's output, so they are inline styles.
        <div
          className="flex h-72 w-full items-center justify-center rounded-md p-8 sm:h-80"
          style={{ background: values.pageColor }}
        >
          <div
            role="img"
            aria-label={s.alt(shadowLayers(values).length, shadowValue(values))}
            className="h-32 w-40 sm:h-40 sm:w-56"
            style={{
              background: values.boxColor,
              borderRadius: values.radius,
              boxShadow: shadowValue(values),
            }}
          />
        </div>
      )}
      code={(values) => [
        { label: 'CSS', text: buildCss(values), filename: 'box-shadow.css' },
        { label: s.shadowValue, text: shadowValue(values) },
      ]}
    />
  );
}
