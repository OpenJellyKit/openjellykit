'use client';

import { TextTransformShell } from '@/shells';
import { markdownTable } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function MarkdownTableGenerator() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'table.md', mime: 'text/markdown' }}
      transform={(input, options) => {
        const result = markdownTable(input, options);
        if (result.padded > 0) {
          return {
            output: result.output,
            notice: { tone: 'warn', text: s.padded(result.padded, result.columns) },
          };
        }
        return {
          output: result.output,
          notice: { tone: 'info', text: s.made(result.rows, result.columns) },
        };
      }}
    />
  );
}
