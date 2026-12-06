import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

type Values = Record<string, FieldValue>;
const inStyle =
  (...styles: string[]) =>
  (values: Values) =>
    styles.includes(String(values.style));
const second = (values: Values) => values.style === 'custom' && values.second === true;

const offset = { min: -50, max: 50, step: 1, unit: s.px };
const percent = { min: 0, max: 100, step: 1, unit: '%' };

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  text: field.text(s.previewText, s.sampleWord, { maxLength: 40 }),
  style: field.segmented(
    s.style,
    { custom: s.custom, long: s.long, hard: s.hard, glow: s.glow },
    'custom',
  ),
  x: field.slider(s.x, 2, offset, { when: inStyle('custom', 'hard') }),
  y: field.slider(s.y, 3, offset, { when: inStyle('custom', 'hard') }),
  blur: field.slider(
    s.blur,
    6,
    { min: 0, max: 60, step: 1, unit: s.px },
    { when: inStyle('custom', 'glow') },
  ),
  color: field.color(s.color, '#0f172a'),
  opacity: field.slider(s.opacity, 35, percent, { when: inStyle('custom', 'glow') }),
  second: field.toggle(s.secondLayer, false, { when: inStyle('custom') }),
  x2: field.slider(s.x2, 0, offset, { when: second }),
  y2: field.slider(s.y2, 1, offset, { when: second }),
  blur2: field.slider(s.blur2, 1, { min: 0, max: 60, step: 1, unit: s.px }, { when: second }),
  color2: field.color(s.color2, '#0f172a', { when: second }),
  opacity2: field.slider(s.opacity2, 40, percent, { when: second }),
  depth: field.slider(
    s.depth,
    16,
    { min: 1, max: 80, step: 1, unit: s.px },
    { when: inStyle('long') },
  ),
  angle: field.slider(
    s.angle,
    45,
    { min: 0, max: 359, step: 1, unit: s.deg },
    { when: inStyle('long'), help: s.angleHelp },
  ),
  fade: field.toggle(s.fade, false, { when: inStyle('long') }),
  strength: field.slider(s.strength, 3, { min: 1, max: 5, step: 1 }, { when: inStyle('glow') }),
  fontSize: field.slider(s.fontSize, 72, { min: 16, max: 160, step: 1, unit: s.px }),
  textColor: field.color(s.textColor, '#c2410c'),
  background: field.color(s.background, '#fff7ed'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
