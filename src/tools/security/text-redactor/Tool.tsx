'use client';

import { TextTransformShell } from '@/shells';
import { redactForDisplay } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function TextRedactor() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, prose: true }}
      output={{ label: s.outputLabel, filename: 'redacted.txt', prose: true }}
      transform={(input, options) => redactForDisplay(input, options)}
      delayMs={150}
    />
  );
}
