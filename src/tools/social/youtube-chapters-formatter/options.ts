import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  style: field.segmented(
    s.timeStyle,
    { short: s.styleShort, uniform: s.styleUniform, padded: s.stylePadded },
    'short',
    { help: s.timeStyleHelp },
  ),
  separator: field.segmented(
    s.separator,
    { space: s.sepSpace, dash: s.sepDash, endash: s.sepEnDash, pipe: s.sepPipe },
    'space',
  ),
  sort: field.toggle(s.sort, true),
  addIntro: field.toggle(s.addIntro, true, { help: s.addIntroHelp }),
  introTitle: field.text(s.introTitle, s.defaultIntroTitle, {
    maxLength: 100,
    when: (v) => v.addIntro === true,
  }),
  videoLength: field.text(s.videoLength, '', {
    placeholder: s.videoLengthPlaceholder,
    maxLength: 12,
    mono: true,
    help: s.videoLengthHelp,
  }),
  minSeconds: field.number(s.minSeconds, 10, { min: 1, max: 600, step: 1, unit: s.secondsUnit }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
