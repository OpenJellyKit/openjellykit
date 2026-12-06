import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const timed = (values: Record<string, unknown>) =>
  values.report === 'full' || values.report === 'reading';

export const fields = {
  report: field.select(
    s.report,
    {
      full: s.reportFull,
      characters: s.reportCharacters,
      lines: s.reportLines,
      paragraphs: s.reportParagraphs,
      sentences: s.reportSentences,
      reading: s.reportReading,
    },
    'full',
  ),
  readingWpm: field.number(s.readingWpm, 230, {
    min: 50,
    max: 1000,
    step: 10,
    unit: s.wordsPerMinuteUnit,
    when: timed,
  }),
  speakingWpm: field.number(s.speakingWpm, 140, {
    min: 50,
    max: 400,
    step: 10,
    unit: s.wordsPerMinuteUnit,
    when: timed,
  }),
  includeCommon: field.toggle(s.includeCommon, false, {
    when: (values) => values.report === 'full',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
