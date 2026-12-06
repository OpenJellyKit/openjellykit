'use client';

import { TextTransformShell } from '@/shells';
import { convertCase } from './logic';
import { s } from './strings';
import { fields } from './options';

const SAMPLE = s.theQuickBrownFox;

export default function CaseConverter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={SAMPLE}
      input={{ label: s.text, placeholder: s.typeOrPasteTextTo, prose: true }}
      output={{ label: s.converted, filename: 'converted.txt', prose: true }}
      transform={(input, options) => convertCase(input, options.style)}
      delayMs={60}
    />
  );
}
