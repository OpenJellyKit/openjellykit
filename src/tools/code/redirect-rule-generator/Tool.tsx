'use client';

import { TextTransformShell } from '@/shells';
import { generateRules } from './logic';
import { fields } from './options';
import { s } from './strings';

const FILENAMES = {
  apache: '.htaccess',
  nginx: 'redirects.conf',
  netlify: '_redirects',
  vercel: 'vercel.json',
} as const;

export default function RedirectRuleGenerator() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => FILENAMES[options.target],
        mime: 'text/plain',
      }}
      transform={(input, options) => {
        const { output, count, skipped } = generateRules(input, options);
        if (skipped > 0) return { output, notice: { tone: 'warn', text: s.netlifyNote(skipped) } };
        return count > 0 ? { output, notice: { tone: 'ok', text: s.summary(count) } } : output;
      }}
    />
  );
}
