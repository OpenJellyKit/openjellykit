'use client';

import { TextTransformShell } from '@/shells';
import { stripHtml } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function StripHtmlTags() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'text.txt', prose: true }}
      transform={(input, options) => stripHtml(input, options)}
    />
  );
}
