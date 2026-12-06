'use client';

import { TextTransformShell } from '@/shells';
import { convertMarkdown } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function MarkdownToHtml() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.output === 'document' ? 'document.html' : 'fragment.html'),
        mime: 'text/html',
      }}
      transform={(input, options, signal) => convertMarkdown(input, options, signal)}
    />
  );
}
