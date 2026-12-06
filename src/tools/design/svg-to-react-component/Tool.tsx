'use client';

import { TextTransformShell } from '@/shells';
import { componentFilename, svgToComponent } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SvgToReactComponent() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: componentFilename, mime: 'text/javascript' }}
      transform={(input, options) => {
        const result = svgToComponent(input, options);
        return {
          output: result.output,
          notice: { tone: 'info', text: s.notice(result.elements, result.dropped) },
        };
      }}
    />
  );
}
