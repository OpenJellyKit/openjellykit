'use client';

import { VisualShell } from '@/shells';
import { backgroundImage, buildCss, describePattern, previewStyle } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CssPatternGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => (
        // The pattern is the tool's output, so it is applied as an inline style.
        <div
          role="img"
          aria-label={describePattern(values)}
          className="h-64 w-full rounded-md shadow-lift sm:h-80"
          style={previewStyle(values)}
        />
      )}
      code={(values) => [
        { label: s.css, text: buildCss(values), filename: 'pattern.css' },
        { label: s.imageValue, text: backgroundImage(values) },
      ]}
    />
  );
}
