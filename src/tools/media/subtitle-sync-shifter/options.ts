import { field, type FieldValue, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const points = {
  when: (values: Record<string, FieldValue>) => values.mode === 'points',
};
const timeInput = { mono: true, placeholder: s.timePlaceholder, maxLength: 24 } as const;

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  mode: field.segmented(s.mode, { offset: s.modeOffset, points: s.modePoints }, 'offset'),
  offset: field.text(s.offset, '0', {
    ...timeInput,
    placeholder: '-1.5',
    help: s.offsetHelp,
    when: (values) => values.mode === 'offset',
  }),
  point1From: field.text(s.point1From, '', { ...timeInput, ...points, help: s.pointsHelp }),
  point1To: field.text(s.point1To, '', { ...timeInput, ...points }),
  point2From: field.text(s.point2From, '', { ...timeInput, ...points }),
  point2To: field.text(s.point2To, '', { ...timeInput, ...points }),
  output: field.select(
    s.output,
    { keep: s.outputKeep, srt: s.outputSrt, vtt: s.outputVtt, ass: s.outputAss },
    'keep',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
