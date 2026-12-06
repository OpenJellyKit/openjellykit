'use client';

import { TextTransformShell } from '@/shells';
import { convertHtml } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function HtmlToMarkdown() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'converted.md', mime: 'text/markdown' }}
      transform={(input, options, signal) => convertHtml(input, options, signal)}
    />
  );
}
