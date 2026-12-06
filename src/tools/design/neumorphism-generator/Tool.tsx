'use client';

import { toStyleObject } from '@/engines/css-effects';
import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import { buildCss, lostShadow, properties, shadowValue, tones } from './logic';
import { fields } from './options';
import { s } from './strings';

const SHAPE_NAMES = { flat: s.flat, concave: s.concave, convex: s.convex, pressed: s.pressed };

export default function NeumorphismGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => (
        // The surface and the element are the tool's output, so they are inline styles.
        <div
          className="flex min-h-80 w-full items-center justify-center rounded-md p-10 sm:min-h-96"
          style={{ background: tones(values).base }}
        >
          <div
            role="img"
            aria-label={s.alt(SHAPE_NAMES[values.shape].toLowerCase(), tones(values).base)}
            className="max-w-full shrink-0"
            style={{
              ...toStyleObject(properties(values)),
              width: values.size,
              aspectRatio: '1 / 1',
            }}
          />
        </div>
      )}
      code={(values) => [
        { label: 'CSS', text: buildCss(values), filename: 'neumorphism.css' },
        { label: s.shadowValue, text: shadowValue(values) },
      ]}
      footer={(values) => {
        const lost = lostShadow(values);
        if (lost === null) return null;
        return <Notice tone="warn">{lost === 'light' ? s.tooLight : s.tooDark}</Notice>;
      }}
    />
  );
}
