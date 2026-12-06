import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  selector: field.text(s.selector, '.scroll-area', {
    mono: true,
    maxLength: 200,
    placeholder: s.selectorPlaceholder,
    help: s.selectorHelp,
  }),
  thumb: field.color(s.thumb, '#0b7c78'),
  thumbHover: field.color(s.thumbHover, '#075f5c', { help: s.thumbHoverHelp }),
  track: field.color(s.track, '#e3ecee'),
  width: field.segmented(s.width, { auto: s.widthAuto, thin: s.widthThin }, 'thin', {
    help: s.widthHelp,
  }),
  size: field.slider(s.size, 12, { min: 4, max: 24, step: 1, unit: s.px }),
  radius: field.slider(s.radius, 6, { min: 0, max: 12, step: 1, unit: s.px }),
  inset: field.slider(s.inset, 2, { min: 0, max: 6, step: 1, unit: s.px }, { help: s.insetHelp }),
  strategy: field.segmented(s.strategy, { both: s.strategyBoth, split: s.strategySplit }, 'split', {
    help: s.strategyHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
