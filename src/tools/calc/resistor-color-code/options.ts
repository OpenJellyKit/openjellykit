import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const digits = {
  black: s.digitOption(s.black, 0),
  brown: s.digitOption(s.brown, 1),
  red: s.digitOption(s.red, 2),
  orange: s.digitOption(s.orange, 3),
  yellow: s.digitOption(s.yellow, 4),
  green: s.digitOption(s.green, 5),
  blue: s.digitOption(s.blue, 6),
  violet: s.digitOption(s.violet, 7),
  grey: s.digitOption(s.grey, 8),
  white: s.digitOption(s.white, 9),
} as const;

const decoding = (values: Record<string, unknown>) => values.mode === 'decode';

export const fields = {
  mode: field.segmented(s.mode, { decode: s.decode, encode: s.encode }, 'decode'),
  bands: field.segmented(s.bands, { '4': s.fourBands, '5': s.fiveBands, '6': s.sixBands }, '4'),
  value: field.text(s.value, '4.7k', {
    mono: true,
    help: s.valueHelp,
    maxLength: 40,
    when: (values) => values.mode === 'encode',
  }),
  d1: field.select(s.digit1, digits, 'yellow', { when: decoding }),
  d2: field.select(s.digit2, digits, 'violet', { when: decoding }),
  d3: field.select(s.digit3, digits, 'black', {
    when: (values) => decoding(values) && values.bands !== '4',
  }),
  multiplier: field.select(
    s.multiplier,
    {
      black: s.multiplierOption(s.black, '1'),
      brown: s.multiplierOption(s.brown, '10'),
      red: s.multiplierOption(s.red, '100'),
      orange: s.multiplierOption(s.orange, '1k'),
      yellow: s.multiplierOption(s.yellow, '10k'),
      green: s.multiplierOption(s.green, '100k'),
      blue: s.multiplierOption(s.blue, '1M'),
      violet: s.multiplierOption(s.violet, '10M'),
      grey: s.multiplierOption(s.grey, '100M'),
      white: s.multiplierOption(s.white, '1G'),
      gold: s.multiplierOption(s.gold, '0.1'),
      silver: s.multiplierOption(s.silver, '0.01'),
    },
    'red',
    { when: decoding },
  ),
  tolerance: field.select(
    s.tolerance,
    {
      brown: s.toleranceOption(s.brown, '1'),
      red: s.toleranceOption(s.red, '2'),
      orange: s.toleranceOption(s.orange, '0.05'),
      yellow: s.toleranceOption(s.yellow, '0.02'),
      green: s.toleranceOption(s.green, '0.5'),
      blue: s.toleranceOption(s.blue, '0.25'),
      violet: s.toleranceOption(s.violet, '0.1'),
      grey: s.toleranceOption(s.grey, '0.01'),
      gold: s.toleranceOption(s.gold, '5'),
      silver: s.toleranceOption(s.silver, '10'),
      none: s.toleranceOption(s.none, '20'),
    },
    'gold',
  ),
  tempco: field.select(
    s.tempco,
    {
      black: s.tempcoOption(s.black, 250),
      brown: s.tempcoOption(s.brown, 100),
      red: s.tempcoOption(s.red, 50),
      orange: s.tempcoOption(s.orange, 15),
      yellow: s.tempcoOption(s.yellow, 25),
      green: s.tempcoOption(s.green, 20),
      blue: s.tempcoOption(s.blue, 10),
      violet: s.tempcoOption(s.violet, 5),
      grey: s.tempcoOption(s.grey, 1),
    },
    'brown',
    { when: (values) => values.bands === '6' },
  ),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
export type DigitColor = Inputs['d1'];
export type MultiplierColor = Inputs['multiplier'];
export type ToleranceColor = Inputs['tolerance'];
export type TempcoColor = Inputs['tempco'];
