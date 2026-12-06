import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  calculate,
  E_SERIES,
  encode,
  formatOhms,
  ohms,
  parseResistance,
  seriesOf,
  decode,
} from './logic';
import { fields, type Inputs } from './options';

const base = defaultValues(fields);
const read = (inputs: Partial<Inputs>) => calculate({ ...base, ...inputs });
const stats = (inputs: Partial<Inputs>) => {
  const [first] = read(inputs).sections;
  return first?.kind === 'stats' ? first.stats.map((stat) => stat.value) : [];
};
const colors = (inputs: Partial<Inputs>) =>
  encode({ ...base, mode: 'encode', ...inputs }).bands.map((band) => band.color);

describe('decode', () => {
  it('reads the 4-band default: yellow violet red gold', () => {
    expect(stats({})).toEqual(['4.7 kΩ', '±5%', '4.465 kΩ to 4.935 kΩ']);
    expect(read({}).summary?.text).toBe('4.7 kΩ ±5%');
  });

  it('reads 5- and 6-band resistors', () => {
    expect(
      stats({
        bands: '5',
        d1: 'brown',
        d2: 'black',
        d3: 'black',
        multiplier: 'brown',
        tolerance: 'brown',
      }),
    ).toEqual(['1 kΩ', '±1%', '990 Ω to 1.01 kΩ']);
    const six = read({
      bands: '6',
      d1: 'red',
      d2: 'red',
      d3: 'black',
      multiplier: 'black',
      tolerance: 'brown',
      tempco: 'brown',
    });
    const [first] = six.sections;
    expect(first?.kind === 'stats' && first.stats[0]?.value).toBe('220 Ω');
    expect(first?.kind === 'stats' && first.stats[3]).toEqual({
      label: 'Temperature coefficient',
      value: '100 ppm/K',
      hint: 'Changes by up to 0.022 Ω per kelvin (°C)',
    });
  });

  it('handles gold and silver multipliers and the extremes', () => {
    expect(stats({ multiplier: 'gold' })[0]).toBe('4.7 Ω');
    expect(stats({ d1: 'brown', d2: 'black', multiplier: 'silver' })[0]).toBe('0.1 Ω');
    expect(stats({ d1: 'white', d2: 'white', multiplier: 'white' })[0]).toBe('99 GΩ');
    expect(stats({ tolerance: 'none' })[1]).toBe('±20%');
    expect(decode({ ...base, tolerance: 'none' }).bands).toHaveLength(3);
  });

  it('lists every band with its meaning', () => {
    const table = read({}).sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows).toEqual([
      ['1', 'Yellow', 'Digit 4'],
      ['2', 'Violet', 'Digit 7'],
      ['3', 'Red', 'Multiply by 100'],
      ['4', 'Gold', 'Tolerance ±5%'],
    ]);
    const silver = read({ multiplier: 'silver' }).sections.find(
      (section) => section.kind === 'table',
    );
    expect(silver?.kind === 'table' && silver.rows[2]?.[2]).toBe('Multiply by 0.01');
    const blue = read({ multiplier: 'blue' }).sections.find((section) => section.kind === 'table');
    expect(blue?.kind === 'table' && blue.rows[2]?.[2]).toBe('Multiply by 1,000,000');
  });

  it('warns about a black first band and non-standard values', () => {
    const notes = read({ d1: 'black', d2: 'yellow' }).sections.filter((x) => x.kind === 'note');
    expect(notes.map((note) => note.kind === 'note' && note.tone)).toEqual(['warn', 'warn']);
    const standard = read({}).sections.at(-1);
    expect(standard).toEqual({
      kind: 'note',
      tone: 'info',
      text: 'A standard value in the E6, E12, E24 series.',
    });
  });
});

describe('encode', () => {
  it('finds the bands for a value', () => {
    expect(colors({ value: '4.7k' })).toEqual(['yellow', 'violet', 'red', 'gold']);
    expect(colors({ value: '4k7' })).toEqual(['yellow', 'violet', 'red', 'gold']);
    expect(colors({ value: '4.7 kΩ' })).toEqual(['yellow', 'violet', 'red', 'gold']);
    expect(colors({ value: '4700 ohms' })).toEqual(['yellow', 'violet', 'red', 'gold']);
    expect(colors({ value: '0R47' })).toEqual(['yellow', 'violet', 'silver', 'gold']);
    expect(colors({ value: 'R47' })).toEqual(['yellow', 'violet', 'silver', 'gold']);
    expect(colors({ value: '47R' })).toEqual(['yellow', 'violet', 'black', 'gold']);
    expect(colors({ value: '10' })).toEqual(['brown', 'black', 'black', 'gold']);
    expect(colors({ value: '1', tolerance: 'none' })).toEqual(['brown', 'black', 'gold']);
    expect(colors({ value: '1M5', bands: '5', tolerance: 'brown' })).toEqual([
      'brown',
      'green',
      'black',
      'yellow',
      'brown',
    ]);
    expect(colors({ value: '4.75k', bands: '6', tolerance: 'brown', tempco: 'red' })).toEqual([
      'yellow',
      'violet',
      'green',
      'brown',
      'brown',
      'red',
    ]);
  });

  it('round-trips through decode', () => {
    for (const value of ['0.1', '2.2', '33', '560', '8.2k', '68k', '1M', '99G']) {
      const reading = encode({ ...base, mode: 'encode', value });
      expect(ohms(reading.resistance)).toBe(ohms(parseResistance(value)));
    }
  });

  it('says why a value cannot be shown', () => {
    const run =
      (value: string, bands: Inputs['bands'] = '4') =>
      () =>
        encode({ ...base, mode: 'encode', value, bands });
    expect(run('')).toThrow('Enter a resistance.');
    expect(run('abc')).toThrow('“abc” is not a resistance this tool can read.');
    expect(run('1T')).toThrow('is not a resistance');
    expect(run('-47')).toThrow('is not a resistance');
    expect(run('١٢')).toThrow('is not a resistance');
    expect(run('4.7k🔥')).toThrow('is not a resistance');
    expect(run('0')).toThrow('A zero-ohm resistor is marked with a single black band.');
    expect(run('0R0')).toThrow('zero-ohm');
    expect(run('4.75k')).toThrow(
      '4.75 kΩ needs more than 2 significant digits, so 4 bands cannot show it.',
    );
    expect(run('4.753k', '5')).toThrow('more than 3 significant digits, so 5 bands');
    expect(run('0.01')).toThrow('With this many bands, the value must be between 0.1 Ω and 99 GΩ.');
    expect(run('0.1', '5')).toThrow('between 1 Ω and 999 GΩ');
    expect(run('100G')).toThrow('between 0.1 Ω and 99 GΩ');
    expect(run('9'.repeat(40))).toThrow('significant digits');
  });
});

describe('helpers', () => {
  it('formats ohms with prefixes', () => {
    expect(formatOhms(0.47)).toBe('0.47 Ω');
    expect(formatOhms(999.9999)).toBe('1 kΩ');
    expect(formatOhms(1_500_000)).toBe('1.5 MΩ');
    expect(formatOhms(0)).toBe('0 Ω');
  });

  it('knows the E-series', () => {
    expect(E_SERIES.map(([name, values]) => [name, values.size])).toEqual([
      ['E6', 6],
      ['E12', 12],
      ['E24', 24],
      ['E48', 48],
      ['E96', 96],
    ]);
    expect(seriesOf('47')).toEqual(['E6', 'E12', 'E24']);
    expect(seriesOf('1')).toEqual(['E6', 'E12', 'E24', 'E48', 'E96']);
    expect(seriesOf('475')).toEqual(['E96']);
    expect(seriesOf('51')).toEqual(['E24']);
    expect(seriesOf('3')).toEqual(['E24']);
    expect(seriesOf('4')).toEqual([]);
    expect(seriesOf('4751')).toEqual([]);
  });
});
