'use client';

import { TextTransformShell } from '@/shells';
import { formatAmounts } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CurrencyFormatter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'amounts.txt', mime: 'text/plain' }}
      transform={(input, options) => formatAmounts(input, options)}
    />
  );
}
