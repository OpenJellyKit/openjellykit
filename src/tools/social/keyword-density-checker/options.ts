import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  size: field.segmented(
    s.phraseLength,
    { one: s.oneWord, two: s.twoWords, three: s.threeWords },
    'one',
  ),
  common: field.toggle(s.leaveOutCommon, true, { help: s.leaveOutCommonHelp }),
  targets: field.text(s.targets, '', {
    placeholder: s.targetsPlaceholder,
    maxLength: 500,
    help: s.targetsHelp,
  }),
  markup: field.segmented(
    s.markup,
    { auto: s.markupAuto, text: s.markupText, html: s.markupHtml },
    'auto',
    { help: s.markupHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
