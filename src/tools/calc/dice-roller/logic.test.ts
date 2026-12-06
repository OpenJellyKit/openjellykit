import { describe, expect, it } from 'vitest';
import type { RandomBelow } from '@/engines/random-draw';
import { ToolError } from '@/lib/errors';
import {
  describeDice,
  flipCoins,
  formatRoll,
  parseNotation,
  roll,
  rollDice,
  rollTerms,
  totalRange,
} from './logic';
import { s } from './strings';

const zero: RandomBelow = () => 0;
const top: RandomBelow = (n) => n - 1;
/** Replays fixed die faces (1-based) in order. */
function faces(...values: number[]): RandomBelow {
  return () => (values.shift() ?? 1) - 1;
}

describe('parseNotation', () => {
  it('reads dice, constants, signs, d% and keep rules', () => {
    expect(parseNotation('2d6+3')).toEqual([
      { kind: 'dice', sign: 1, count: 2, sides: 6, source: '2d6' },
      { kind: 'constant', sign: 1, value: 3 },
    ]);
    expect(parseNotation(' D20 − 1d4 ')).toMatchObject([
      { kind: 'dice', sign: 1, count: 1, sides: 20 },
      { kind: 'dice', sign: -1, count: 1, sides: 4 },
    ]);
    expect(parseNotation('d%')).toMatchObject([{ count: 1, sides: 100 }]);
    expect(parseNotation('4d6kh3')).toMatchObject([{ keep: { which: 'high', count: 3 } }]);
    expect(parseNotation('2d20k1')).toMatchObject([{ keep: { which: 'high', count: 1 } }]);
    expect(parseNotation('2d20kl1')).toMatchObject([{ keep: { which: 'low', count: 1 } }]);
    expect(parseNotation('-2+5')).toEqual([
      { kind: 'constant', sign: -1, value: 2 },
      { kind: 'constant', sign: 1, value: 5 },
    ]);
  });

  it('explains what it cannot read', () => {
    const cases: [string, string][] = [
      ['', s.enterNotation],
      ['   ', s.enterNotation],
      ['2d6+', s.unreadable('+')],
      ['3x6', s.unreadable('3x6')],
      ['🎲', s.unreadable('🎲')],
      ['2d6*2', s.unreadable('2d6*2')],
      ['0d6', s.badCount('1,000')],
      ['1001d6', s.badCount('1,000')],
      ['600d6+600d6', s.badCount('1,000')],
      ['1d0', s.badSides('1,000,000')],
      ['1d1000001', s.badSides('1,000,000')],
      ['4d6kh5', s.badKeep('4d6kh5')],
      ['4d6kh0', s.badKeep('4d6kh0')],
      ['1d6+1000000001', s.hugeNumber('1,000,000,000')],
      [Array.from({ length: 21 }, () => '1').join('+'), s.tooManyTerms(20)],
      ['1'.repeat(201), s.tooManyTerms(20)],
    ];
    for (const [text, message] of cases) {
      expect(() => parseNotation(text), text).toThrow(ToolError);
      expect(() => parseNotation(text), text).toThrow(message);
    }
  });
});

describe('rolling', () => {
  it('adds the dice and the modifier', () => {
    expect(rollDice('2d6+3', faces(4, 6))).toBe('13 = [4, 6] + 3');
    expect(rollDice('1d20-1d4', faces(17, 3))).toBe('14 = [17] − [3]');
    expect(rollDice('-1d4+10', faces(2))).toBe('8 = −[2] + 10');
  });

  it('keeps the highest or lowest, keeping the earliest of equal dice', () => {
    expect(rollDice('4d6kh3', faces(1, 5, 1, 6))).toBe('12 = [1, 5, (1), 6]');
    expect(rollDice('2d20kl1', faces(15, 4))).toBe('4 = [(15), 4]');
    expect(rollDice('3d6kh2', faces(3, 3, 3))).toBe('6 = [3, 3, (3)]');
  });

  it('reaches both extremes', () => {
    expect(rollTerms(parseNotation('3d6'), zero).total).toBe(3);
    expect(rollTerms(parseNotation('3d6'), top).total).toBe(18);
    expect(rollTerms(parseNotation('1000d1000000'), top).total).toBe(1_000_000_000);
  });

  it('is fair over many rolls', () => {
    const counts = new Map<number, number>();
    for (let i = 0; i < 36_000; i++) {
      const { total } = rollTerms(parseNotation('2d6'));
      counts.set(total, (counts.get(total) ?? 0) + 1);
    }
    // 7 comes up 6 times in 36; 2 and 12 once in 36.
    expect(Math.abs((counts.get(7) ?? 0) - 6000)).toBeLessThan(400);
    expect(Math.abs((counts.get(2) ?? 0) - 1000)).toBeLessThan(200);
    expect(Math.abs((counts.get(12) ?? 0) - 1000)).toBeLessThan(200);
    expect([...counts.keys()].every((total) => total >= 2 && total <= 12)).toBe(true);
  });

  it('formats a roll of constants only', () => {
    expect(formatRoll(rollTerms(parseNotation('5')))).toBe('5 = 5');
  });
});

describe('coins', () => {
  it('names a single flip', () => {
    expect(flipCoins(1, zero)).toBe(s.heads);
    expect(flipCoins(1, top)).toBe(s.tails);
  });

  it('summarises many flips', () => {
    expect(flipCoins(3, faces(1, 2, 1))).toBe(s.coinSummary(2, 1, 'H T H'));
    const many = flipCoins(1000);
    expect(many).toMatch(/^\d+ heads, \d+ tails: [HT]( [HT]){999}$/);
  });

  it('refuses impossible counts', () => {
    for (const count of [0, 1001, 2.5, Number.NaN]) {
      expect(() => flipCoins(count)).toThrow(s.badCoins('1,000'));
    }
  });

  it('dispatches by mode', () => {
    expect(roll({ mode: 'coins', notation: 'nonsense', coins: 1 }, zero)).toBe(s.heads);
    expect(roll({ mode: 'dice', notation: '1d6', coins: 0 }, top)).toBe('6 = [6]');
  });
});

describe('range', () => {
  it('gives the span and the average of plain dice', () => {
    expect(totalRange(parseNotation('2d6+3'))).toEqual({ min: 5, max: 15, average: 10 });
    expect(totalRange(parseNotation('1d20-1d4'))).toEqual({ min: -3, max: 19, average: 8 });
    expect(totalRange(parseNotation('4d6kh3'))).toEqual({ min: 3, max: 18, average: null });
  });

  it('describes dice, not coins or broken notation', () => {
    expect(describeDice({ mode: 'dice', notation: '2d6', coins: 1 })).toBe(
      s.rangeAverage('2', '12', '7'),
    );
    expect(describeDice({ mode: 'dice', notation: '4d6kh3', coins: 1 })).toBe(
      s.withDropped(s.range('3', '18')),
    );
    expect(describeDice({ mode: 'dice', notation: 'xx', coins: 1 })).toBeNull();
    expect(describeDice({ mode: 'coins', notation: '2d6', coins: 1 })).toBeNull();
  });
});
