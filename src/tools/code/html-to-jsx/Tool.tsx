'use client';

import { code } from '@/lib/strings';
import { TextTransformShell } from '@/shells';
import { htmlToJsx } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function HtmlToJsx() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) =>
          options.wrap === 'component'
            ? `${options.componentName.trim() || code`Component`}.jsx`
            : 'markup.jsx',
        mime: 'text/javascript',
      }}
      transform={(input, options) => {
        const { output, removedHandlers, removedAttributes } = htmlToJsx(input, options);
        const notes: string[] = [];
        if (removedHandlers.length > 0) {
          notes.push(s.removedHandlers(removedHandlers.length, removedHandlers.join(', ')));
        }
        if (removedAttributes.length > 0) {
          notes.push(s.removedAttributes(removedAttributes.length, removedAttributes.join(', ')));
        }
        if (notes.length === 0) return output;
        return { output, notice: { tone: 'warn', text: notes.join(' ') } };
      }}
    />
  );
}
