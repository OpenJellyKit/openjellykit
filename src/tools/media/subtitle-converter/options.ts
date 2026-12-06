import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  from: field.segmented(s.from, { subtitles: s.fromSubtitles, text: s.fromText }, 'subtitles'),
  to: field.select(s.to, { srt: s.toSrt, vtt: s.toVtt, ass: s.toAss, txt: s.toTxt }, 'vtt'),
  cueSeconds: field.number(s.cueSeconds, 3, {
    min: 0.5,
    max: 60,
    step: 0.5,
    unit: s.unit,
    help: s.cueSecondsHelp,
    when: (values) => values.from === 'text',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
