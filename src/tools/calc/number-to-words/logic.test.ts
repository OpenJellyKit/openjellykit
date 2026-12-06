import { describe, expect, it } from 'vitest';
import { applyCase, calculate, spell } from './logic';
import type { Inputs } from './options';

const base: Inputs = { number: '1234.56', form: 'cardinal', style: 'us', letterCase: 'lower' };

describe('spell', () => {
  it('spells the sample', () => {
    expect(spell(base)).toBe('one thousand two hundred thirty-four point five six');
  });

  it('applies every option', () => {
    expect(spell({ ...base, number: '121', style: 'uk' })).toBe('one hundred and twenty-one');
    expect(spell({ ...base, number: '121', form: 'ordinal' })).toBe('one hundred twenty-first');
    expect(spell({ ...base, number: '7', letterCase: 'sentence' })).toBe('Seven');
    expect(spell({ ...base, number: '-7', letterCase: 'upper' })).toBe('MINUS SEVEN');
  });

  it('handles a very large whole number exactly', () => {
    expect(spell({ ...base, number: '1,000,000,000,000,000,000,001' })).toBe('one sextillion one');
  });

  it('reports errors in words', () => {
    expect(() => spell({ ...base, number: '' })).toThrow('Enter a number to spell out.');
    expect(() => spell({ ...base, number: 'twelve' })).toThrow('“twelve” is not a number.');
    expect(() => spell({ ...base, number: '1.5', form: 'ordinal' })).toThrow(
      'Only a whole number has an ordinal form.',
    );
  });
});

describe('applyCase', () => {
  it('leaves an empty string alone', () => {
    expect(applyCase('', 'sentence')).toBe('');
  });
});

describe('calculate', () => {
  it('counts words and explains decimals', () => {
    const readout = calculate(base);
    const rows = readout.sections[0];
    expect(rows?.kind === 'rows' && rows.rows[1]?.value).toBe('8');
    expect(readout.sections[1]?.kind).toBe('note');
    expect(calculate({ ...base, number: '12' }).sections).toHaveLength(1);
  });
});
