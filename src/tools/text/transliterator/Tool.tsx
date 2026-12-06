'use client';

import { TextTransformShell } from '@/shells';
import { noticeFor, transliterate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function Transliterator() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, prose: true }}
      output={{ label: s.outputLabel, filename: 'transliterated.txt', prose: true }}
      transform={(input, options) => {
        const result = transliterate(input, options);
        const { letters, fallback, untouched } = result;
        const notice = noticeFor(result);
        const text = {
          untouchedAndFallback: () => s.untouchedAndFallback(letters, fallback, untouched),
          untouched: () => s.untouched(letters, untouched),
          nothing: () => s.nothingToConvert,
          fallback: () => s.convertedWithFallback(letters, fallback),
          converted: () => s.converted(letters),
        }[notice.kind]();
        return { output: result.output, notice: { tone: notice.tone, text } };
      }}
    />
  );
}
