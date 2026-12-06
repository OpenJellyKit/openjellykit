'use client';

import { TextTransformShell } from '@/shells';
import { convertQuotes } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SmartQuotesToStraight() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, prose: true }}
      output={{ label: s.outputLabel, filename: 'quotes.txt', prose: true }}
      swap={(options) => ({ direction: options.direction === 'curl' ? 'straighten' : 'curl' })}
      transform={(input, options) => {
        const result = convertQuotes(input, options);
        return { output: result.output, notice: { tone: 'info', text: s.changed(result.changed) } };
      }}
    />
  );
}
