'use client';

import { VisualShell } from '@/shells';
import { buildCss, buildGradient, describeGradient } from './logic';
import { s } from './strings';
import { fields } from './options';

export default function CssGradientGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => (
        // The gradient is the tool's output, so it is applied as an inline style.
        <div
          role="img"
          aria-label={describeGradient(values)}
          className="h-64 w-full rounded-md shadow-lift sm:h-80"
          style={{ background: buildGradient(values) }}
        />
      )}
      code={(values) => [
        { label: 'CSS', text: buildCss(values), filename: 'gradient.css' },
        { label: s.gradientValue, text: buildGradient(values) },
      ]}
    />
  );
}
