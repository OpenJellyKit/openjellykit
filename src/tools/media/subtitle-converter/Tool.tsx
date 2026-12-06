'use client';

import { FORMAT_EXTENSIONS } from '@/engines/subtitles';
import { code } from '@/lib/strings';
import { TextTransformShell } from '@/shells';
import { convertSubtitles } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SubtitleConverter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => code`subtitles.${FORMAT_EXTENSIONS[options.to]}`,
      }}
      swap={(options) => (options.to === 'txt' ? { from: 'text' } : { from: 'subtitles' })}
      transform={(input, options) => {
        const { output, notice, tone } = convertSubtitles(input, options);
        return { output, notice: { tone, text: notice } };
      }}
    />
  );
}
