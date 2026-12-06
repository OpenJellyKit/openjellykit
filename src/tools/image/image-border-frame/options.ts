import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const hasShadow = (v: Record<string, unknown>) => Number(v.shadow) > 0;

export const fields = {
  border: field.slider(
    s.border,
    3,
    { min: 0, max: 25, step: 0.1, unit: s.percent },
    { help: s.borderHelp },
  ),
  borderColor: field.color(s.borderColor, '#ffffff', { when: (v) => Number(v.border) > 0 }),
  radius: field.slider(
    s.radius,
    2,
    { min: 0, max: 50, step: 0.5, unit: s.percent },
    { help: s.radiusHelp },
  ),
  space: field.slider(
    s.space,
    6,
    { min: 0, max: 30, step: 0.5, unit: s.percent },
    { help: s.spaceHelp },
  ),
  transparent: field.toggle(s.transparent, false, { help: s.transparentHelp }),
  background: field.color(s.background, '#e9e5dd', { when: (v) => v.transparent !== true }),
  shadow: field.slider(
    s.shadow,
    2,
    { min: 0, max: 10, step: 0.1, unit: s.percent },
    { help: s.shadowHelp },
  ),
  shadowOffset: field.slider(
    s.shadowOffset,
    1,
    { min: 0, max: 10, step: 0.1, unit: s.percent },
    { when: hasShadow },
  ),
  shadowOpacity: field.slider(
    s.shadowOpacity,
    35,
    { min: 5, max: 100, step: 1, unit: s.percent },
    { when: hasShadow },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
