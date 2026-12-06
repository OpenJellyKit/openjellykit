'use client';

import { useState } from 'react';
import { FORMAT_EXTENSIONS, type SubtitleFormat } from '@/engines/subtitles';
import { code } from '@/lib/strings';
import { TextTransformShell } from '@/shells';
import { shiftSubtitles } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SubtitleSyncShifter() {
  // "Same format" depends on the input, which the file name callback does not see.
  const [detected, setDetected] = useState<SubtitleFormat>('srt');
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) =>
          code`subtitles-retimed.${FORMAT_EXTENSIONS[options.output === 'keep' ? detected : options.output]}`,
      }}
      transform={(input, options) => {
        const { output, format, notice, tone } = shiftSubtitles(input, options);
        if (options.output === 'keep') setDetected(format);
        return { output, notice: { tone, text: notice } };
      }}
    />
  );
}
