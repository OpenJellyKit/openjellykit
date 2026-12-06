'use client';

import { VisualShell } from '@/shells';
import { buildCss, buildLonghand, radiusValue } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function BorderRadiusGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => (
        // The colors, size and radius are the tool's output, so they are inline styles.
        <div
          className="flex h-80 w-full items-center justify-center overflow-hidden rounded-md p-4 sm:h-96"
          style={{ background: values.page }}
        >
          <div
            role="img"
            aria-label={s.alt(radiusValue(values))}
            className="max-w-full shrink-0"
            style={{
              width: values.width,
              height: values.height,
              background: values.fill,
              borderRadius: radiusValue(values),
            }}
          />
        </div>
      )}
      code={(values) => [
        { label: 'CSS', text: buildCss(values), filename: 'border-radius.css' },
        { label: s.longhand, text: buildLonghand(values) },
      ]}
    />
  );
}
