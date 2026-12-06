'use client';

import { TextTransformShell } from '@/shells';
import { joinSplitLines } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function JoinSplitLines() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'result.txt' }}
      swap={(options) =>
        options.mode === 'join'
          ? { mode: 'split', delimiter: options.separator }
          : { mode: 'join', separator: options.delimiter }
      }
      transform={(input, options) => {
        const result = joinSplitLines(input, options);
        const text = result.mode === 'join' ? s.joined(result.count) : s.splitInto(result.count);
        return { output: result.output, notice: { tone: 'info', text } };
      }}
    />
  );
}
