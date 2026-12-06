'use client';

import { TextTransformShell } from '@/shells';
import { cleanText, summarize } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function TrackingLinkCleaner() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.resultLabel, filename: 'clean-links.txt' }}
      transform={(input, options) => {
        const result = cleanText(input, options.scope);
        return {
          output: result.output,
          notice: { tone: result.links === 0 ? 'warn' : 'info', text: summarize(result) },
        };
      }}
    />
  );
}
