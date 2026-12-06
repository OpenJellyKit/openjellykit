import { describe, expect, it } from 'vitest';
import { calculate, engineering, readQuantity, solve } from './logic';
import type { Inputs } from './options';

const blank: Inputs = { voltage: '', current: '', resistance: '', power: '' };
const run = (inputs: Partial<Inputs>) => calculate({ ...blank, ...inputs });
const shown = (inputs: Partial<Inputs>) => {
  const [stats] = run(inputs).sections;
  return stats?.kind === 'stats' ? stats.stats.map((stat) => stat.value) : [];
};

describe('readQuantity', () => {
  it('reads plain numbers, prefixes and units', () => {
    expect(readQuantity('12', 'voltage')).toBe(12);
    expect(readQuantity('4.7k', 'resistance')).toBe(4700);
    expect(readQuantity('4.7 kΩ', 'resistance')).toBe(4700);
    expect(readQuantity('1 kohm', 'resistance')).toBe(1000);
    expect(readQuantity('2.2M', 'resistance')).toBe(2_200_000);
    expect(readQuantity('20 mA', 'current')).toBe(0.02);
    expect(readQuantity('150u', 'current')).toBe(0.00015);
    expect(readQuantity('150µA', 'current')).toBe(0.00015);
    expect(readQuantity('150μ', 'current')).toBe(0.00015);
    expect(readQuantity('250mW', 'power')).toBe(0.25);
    expect(readQuantity('5MV', 'voltage')).toBe(5_000_000);
    expect(readQuantity('3 volts', 'voltage')).toBe(3);
    expect(readQuantity('1.5e-3', 'current')).toBe(0.0015);
    expect(readQuantity('−5', 'voltage')).toBe(-5);
    expect(readQuantity('1p', 'current')).toBe(1e-12);
    expect(readQuantity('  ', 'voltage')).toBeUndefined();
  });

  it('refuses what it cannot read, naming the field', () => {
    expect(() => readQuantity('abc', 'voltage')).toThrow(
      'Voltage: “abc” is not a number this tool can read.',
    );
    expect(() => readQuantity('5 V', 'current')).toThrow('Current: “5 V” is not a number');
    expect(() => readQuantity('1,000', 'resistance')).toThrow('Resistance: “1,000”');
    expect(() => readQuantity('5kk', 'power')).toThrow('Power: “5kk”');
    expect(() => readQuantity('⚡12', 'voltage')).toThrow('is not a number');
    expect(() => readQuantity('1e400', 'voltage')).toThrow('is not a number');
    expect(() => readQuantity('1e300T', 'voltage')).toThrow('The result is too large to show.');
  });
});

describe('solve', () => {
  it('solves every pair with known answers', () => {
    expect(solve({ voltage: 5, current: 0.02 })).toEqual({
      voltage: 5,
      current: 0.02,
      resistance: 250,
      power: 0.1,
    });
    expect(solve({ voltage: 9, resistance: 3 })).toEqual({
      voltage: 9,
      current: 3,
      resistance: 3,
      power: 27,
    });
    expect(solve({ voltage: 230, power: 2000 })).toEqual({
      voltage: 230,
      current: 8.69565217391304,
      resistance: 26.45,
      power: 2000,
    });
    expect(solve({ current: 2, resistance: 8 })).toEqual({
      voltage: 16,
      current: 2,
      resistance: 8,
      power: 32,
    });
    expect(solve({ current: 0.5, power: 10 })).toEqual({
      voltage: 20,
      current: 0.5,
      resistance: 40,
      power: 10,
    });
    expect(solve({ resistance: 100, power: 0.25 })).toEqual({
      voltage: 5,
      current: 0.05,
      resistance: 100,
      power: 0.25,
    });
    expect(solve({ resistance: 100, power: 0 })).toEqual({
      voltage: 0,
      current: 0,
      resistance: 100,
      power: 0,
    });
  });

  it('round-trips: any pair of a solution gives the same solution back', () => {
    const full = solve({ voltage: 12, resistance: 470 });
    const keys = ['voltage', 'current', 'resistance', 'power'] as const;
    for (const a of keys) {
      for (const b of keys) {
        if (a >= b) continue;
        const again = solve({ [a]: full[a], [b]: full[b] });
        for (const k of keys) expect(again[k]).toBeCloseTo(full[k], 10);
      }
    }
  });

  it('refuses impossible combinations with a reason', () => {
    expect(() => solve({ voltage: 1 })).toThrow('Enter exactly two of the four values.');
    expect(() => solve({ voltage: 1, current: 1, resistance: 1 })).toThrow('exactly two');
    expect(() => solve({ voltage: 5, resistance: 0 })).toThrow(
      'Resistance must be greater than zero.',
    );
    expect(() => solve({ voltage: 5, resistance: -10 })).toThrow('greater than zero');
    expect(() => solve({ voltage: 0, current: 1 })).toThrow('greater than zero');
    expect(() => solve({ voltage: 5, current: 0 })).toThrow(
      'With zero current the resistance cannot be worked out.',
    );
    expect(() => solve({ voltage: 5, current: -1 })).toThrow(
      'Voltage and current must have the same sign.',
    );
    expect(() => solve({ voltage: 5, power: -1 })).toThrow(
      'Power cannot be negative for a resistor.',
    );
    expect(() => solve({ voltage: 0, power: 1 })).toThrow('With zero voltage');
    expect(() => solve({ voltage: 5, power: 0 })).toThrow('Power must be greater than zero here.');
    expect(() => solve({ current: 0, power: 3 })).toThrow('With zero current');
    expect(() => solve({ current: 1, power: 0 })).toThrow('Power must be greater than zero');
    expect(() => solve({ voltage: 1e300, resistance: 1e-300 })).toThrow('too large');
  });
});

describe('engineering', () => {
  it('picks the nearest prefix and six figures', () => {
    expect(engineering(0.0255319148936, 'A')).toBe('25.5319 mA');
    expect(engineering(4700, 'Ω')).toBe('4.7 kΩ');
    expect(engineering(999.9995, 'Ω')).toBe('1 kΩ');
    expect(engineering(999_999.5, 'Ω')).toBe('1 MΩ');
    expect(engineering(-0.005, 'V')).toBe('-5 mV');
    expect(engineering(0, 'W')).toBe('0 W');
    expect(engineering(1, 'V')).toBe('1 V');
    expect(engineering(1.5e-14, 'A')).toBe('0.015 pA');
    expect(engineering(2e15, 'W')).toBe('2000 TW');
  });
});

describe('calculate', () => {
  it('shows every value with the formula used', () => {
    expect(shown({ voltage: '12', resistance: '470' })).toEqual([
      '12 V',
      '25.5319 mA',
      '470 Ω',
      '306.383 mW',
    ]);
    const readout = run({ voltage: '12', resistance: '470' });
    expect(readout.summary?.text).toBe('12 V, 25.5319 mA, 470 Ω, 306.383 mW');
    const [stats, exact] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.hint)).toEqual([
      'Given',
      'Worked out: I = V / R',
      'Given',
      'Worked out: P = V² / R',
    ]);
    expect(exact?.kind === 'rows' && exact.rows[1]?.value).toBe('0.025531914893617 A');
  });

  it('names the right formula for each pair', () => {
    const hints = (inputs: Partial<Inputs>) => {
      const [stats] = run(inputs).sections;
      return stats?.kind === 'stats' ? stats.stats.map((stat) => stat.hint) : [];
    };
    expect(hints({ current: '2', resistance: '8' })).toContain('Worked out: V = I × R');
    expect(hints({ current: '2', resistance: '8' })).toContain('Worked out: P = I² × R');
    expect(hints({ resistance: '100', power: '1' })).toContain('Worked out: V = √(P × R)');
    expect(hints({ resistance: '100', power: '1' })).toContain('Worked out: I = √(P / R)');
    expect(hints({ voltage: '10', power: '1' })).toContain('Worked out: R = V² / P');
    expect(hints({ current: '1', power: '4' })).toContain('Worked out: R = P / I²');
    expect(hints({ current: '1', power: '4' })).toContain('Worked out: V = P / I');
  });

  it('explains negative voltage and current', () => {
    const readout = run({ voltage: '-5', current: '-10m' });
    expect(shown({ voltage: '-5', current: '-10m' })).toEqual(['-5 V', '-10 mA', '500 Ω', '50 mW']);
    expect(readout.sections.some((section) => section.kind === 'note')).toBe(true);
  });
});
