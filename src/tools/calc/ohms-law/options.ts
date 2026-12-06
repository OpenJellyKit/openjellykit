import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  voltage: field.text(s.voltage, '12', {
    mono: true,
    placeholder: s.placeholder,
    help: s.voltageHelp,
    maxLength: 40,
  }),
  current: field.text(s.current, '', {
    mono: true,
    placeholder: s.placeholder,
    help: s.currentHelp,
    maxLength: 40,
  }),
  resistance: field.text(s.resistance, '470', {
    mono: true,
    placeholder: s.placeholder,
    help: s.resistanceHelp,
    maxLength: 40,
  }),
  power: field.text(s.power, '', {
    mono: true,
    placeholder: s.placeholder,
    help: s.powerHelp,
    maxLength: 40,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
