'use client';

import { TextTransformShell } from '@/shells';
import { generateToc } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function MarkdownTocGenerator() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'table-of-contents.md', mime: 'text/markdown' }}
      transform={async (input, options) => {
        const result = await generateToc(input, options);
        return { output: result.output, notice: { tone: 'info', text: s.summary(result.listed) } };
      }}
    />
  );
}
