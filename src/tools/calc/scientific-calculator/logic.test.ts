import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { KEYS } from './keys';
import {
  cosDegrees,
  evaluateExpression,
  normalise,
  realPowerSign,
  sinDegrees,
  tanDegrees,
  type Answer,
} from './logic';
import type { AngleUnit } from './options';
import { s } from './strings';

async function errorOf(run: () => Promise<unknown>): Promise<ToolError> {
  try {
    await run();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

const calc = async (text: string, angle: AngleUnit = 'deg', ans: Answer | null = null) =>
  (await evaluateExpression(text, angle, ans)).text;

describe('arithmetic', () => {
  it('follows the usual order of operations', async () => {
    expect(await calc('2 + 3 * 4')).toBe('14');
    expect(await calc('(2 + 3) * 4')).toBe('20');
    expect(await calc('2^3^2')).toBe('512');
    expect(await calc('-2^2')).toBe('-4');
    expect(await calc('10 / 4')).toBe('2.5');
    expect(await calc('2pi')).toBe('6.28318530718');
  });

  it('hides binary noise', async () => {
    expect(await calc('0.1 + 0.2')).toBe('0.3');
    expect(await calc('1.1 * 1.1')).toBe('1.21');
  });

  it('accepts the printed symbols', async () => {
    expect(normalise('3 × 4 ÷ 2 − π')).toBe('3 * 4 / 2 - pi');
    expect(await calc('6 × 7')).toBe('42');
    expect(await calc('√16 + ∛27')).toBe('7');
    expect(normalise('√2π + √(9) + ∛e + √exp(2)')).toBe(
      'sqrt(2)pi + sqrt(9) + cbrt(e) + sqrtexp(2)',
    );
  });

  it('handles factorials, percent and modulo', async () => {
    expect(await calc('5!')).toBe('120');
    expect(await calc('0!')).toBe('1');
    expect(await calc('170!')).toBe('7.25741561531 × 10³⁰⁶');
    expect(await calc('50%')).toBe('0.5');
    expect(await calc('17 mod 5')).toBe('2');
    expect(await calc('mod(-17, 5)')).toBe('3');
  });

  it('works with very large and very small numbers', async () => {
    expect(await calc('2^1000')).toBe('1.07150860719 × 10³⁰¹');
    expect(await calc('1e-300 * 1e-5')).toBe('1 × 10⁻³⁰⁵');
  });
});

describe('functions', () => {
  it('gives exact values at familiar angles in degrees', async () => {
    expect(await calc('sin(30)')).toBe('0.5');
    expect(await calc('cos(90)')).toBe('0');
    expect(await calc('tan(45)')).toBe('1');
    expect(await calc('sin(180)')).toBe('0');
    expect(await calc('cos(60)')).toBe('0.5');
    expect(await calc('asin(0.5)')).toBe('30');
    expect(await calc('atan(1)')).toBe('45');
    expect(await calc('acos(-1)')).toBe('180');
  });

  it('uses radians when asked', async () => {
    expect(await calc('sin(pi / 2)', 'rad')).toBe('1');
    expect(await calc('cos(0)', 'rad')).toBe('1');
    expect(await calc('atan(1) * 4', 'rad')).toBe('3.14159265359');
  });

  it('reads ln as natural and log as base 10', async () => {
    expect(await calc('ln(e)')).toBe('1');
    expect(await calc('log(1000)')).toBe('3');
    expect(await calc('log(8, 2)')).toBe('3');
    expect(await calc('log2(1024)')).toBe('10');
    expect(await calc('exp(0)')).toBe('1');
  });

  it('takes roots, real where a real root exists', async () => {
    expect(await calc('sqrt(2)')).toBe('1.41421356237');
    expect(await calc('root(81, 4)')).toBe('3');
    expect(await calc('root(-8, 3)')).toBe('-2');
    expect(await calc('(-8)^(1/3)')).toBe('-2');
    expect(await calc('(-8)^(2/3)')).toBe('4');
    expect(await calc('cbrt(-27)')).toBe('-3');
  });

  it('gives complex results for even roots of negatives', async () => {
    const result = await evaluateExpression('sqrt(-4)', 'deg', null);
    expect(result).toMatchObject({ text: '2i', complex: true, answer: { re: 0, im: 2 } });
    expect(await calc('(-4)^0.5')).toBe('2i');
    expect(await calc('i^2')).toBe('-1');
    expect(await calc('root(-4, 2)')).toBe('2i');
    expect(await calc('root(-16, 4)')).toBe('1.41421356237 + 1.41421356237i');
  });

  it('rounds and takes absolute values', async () => {
    expect(await calc('round(2.567, 2)')).toBe('2.57');
    expect(await calc('floor(-2.5)')).toBe('-3');
    expect(await calc('ceil(2.1)')).toBe('3');
    expect(await calc('abs(-7)')).toBe('7');
  });
});

describe('ans', () => {
  it('continues from the previous answer', async () => {
    expect(await calc('ans * 2', 'deg', { re: 21, im: 0 })).toBe('42');
    expect(await calc('ans + 1', 'deg', { re: 0, im: 2 })).toBe('1 + 2i');
    expect((await errorOf(() => calc('ans + 1'))).message).toBe(s.noAns);
  });
});

describe('errors', () => {
  it('explains syntax errors with a position', async () => {
    const error = await errorOf(() => calc('2 + * 3'));
    expect(error.message).toBe(s.syntax);
    expect(error.detail).toMatch(/character \d+/);
    expect((await errorOf(() => calc('(2 + 3'))).message).toBe(s.syntax);
    expect((await errorOf(() => calc('   '))).message).toBe(s.syntax);
  });

  it('refuses anything that is not a calculation', async () => {
    for (const hostile of [
      'x = 3',
      'f(x) = x^2',
      '[1, 2, 3]',
      '1:1000000000',
      '"text"',
      '2 == 2',
      'a.b',
      '5 cm',
      'import({}, {})',
      'evaluate("1+1")',
      'parse("1")',
      'createUnit("foo")',
      '2 ? 3 : 4',
      'zeros(100000, 100000)',
    ]) {
      const error = await errorOf(() => calc(hostile));
      expect([s.notAllowed, s.syntax]).toContain(
        error.message.startsWith('“') ? s.notAllowed : error.message,
      );
    }
  });

  it('names unknown things and missing brackets', async () => {
    expect((await errorOf(() => calc('foo(2)'))).message).toBe(s.unknownName('foo'));
    expect((await errorOf(() => calc('x + 1'))).message).toBe(s.unknownName('x'));
    expect((await errorOf(() => calc('sin 30'))).message).toBe(s.needsBrackets('sin'));
    expect((await errorOf(() => calc('sin(1, 2)'))).message).toBe(s.arity('sin'));
    expect((await errorOf(() => calc('😀 + 1'))).message).toBe(s.syntax);
  });

  it('reports results with no value', async () => {
    expect((await errorOf(() => calc('1 / 0'))).message).toBe(s.divideByZero);
    expect((await errorOf(() => calc('171!'))).message).toBe(s.overflow);
    expect((await errorOf(() => calc('10^400'))).message).toBe(s.overflow);
    expect((await errorOf(() => calc('(-1)!'))).message).toBe(s.factorialDomain);
    expect((await errorOf(() => calc('2.5!'))).message).toBe(s.factorialDomain);
    expect((await errorOf(() => calc('tan(90)'))).message).toBe(s.tanUndefined);
    expect((await errorOf(() => calc('asin(2)'))).message).toBe(s.domain('asin'));
    expect((await errorOf(() => calc('sin(i)'))).message).toBe(s.complexDegrees);
    expect(await calc('asin(2)', 'rad')).toMatch(/i$/);
  });

  it('refuses over-long input', async () => {
    expect((await errorOf(() => calc('1+'.repeat(200) + '1'))).message).toBe(s.tooLong(300));
  });
});

describe('degree helpers', () => {
  it('are exact at multiples of 30 and 90 degrees, in any turn', () => {
    expect(sinDegrees(-90)).toBe(-1);
    expect(sinDegrees(390)).toBe(0.5);
    expect(cosDegrees(-180)).toBe(-1);
    expect(cosDegrees(270)).toBe(0);
    expect(tanDegrees(-45)).toBe(-1);
    expect(tanDegrees(180)).toBe(0);
    expect(sinDegrees(45)).toBeCloseTo(Math.SQRT1_2, 15);
  });

  it('finds when a negative base has a real power', () => {
    expect(realPowerSign(1 / 3)).toBe(-1);
    expect(realPowerSign(2 / 3)).toBe(1);
    expect(realPowerSign(0.5)).toBe(0);
    expect(realPowerSign(0.2)).toBe(-1);
  });
});

describe('keypad', () => {
  it('has unique accessible names and five keys a row', () => {
    const names = KEYS.map((key) => key.name);
    expect(new Set(names).size).toBe(names.length);
    const width = KEYS.reduce((sum, key) => sum + (key.wide ? 3 : 1), 0);
    expect(width % 5).toBe(0);
  });

  it('inserts only what the evaluator accepts', async () => {
    // Each insertion, completed into the smallest expression that uses it.
    const complete = (text: string) => {
      if (text === 'root(' || text === 'log(') return `${text}8, 2)`;
      if (text.endsWith('(')) return `${text}1)`;
      if (text === ')') return '(2)';
      if (text === ', ') return 'log(8, 2)';
      if (text === '.') return '0.5';
      if (/^[+*/^%-]$/.test(text) || text === '10^') return `2${text}2`;
      if (text === '^2' || text === '!') return `3${text}`;
      return text;
    };
    for (const key of KEYS) {
      if (!('insert' in key.action)) continue;
      const probe = complete(key.action.insert);
      await expect(calc(probe, 'deg', { re: 1, im: 0 }), probe).resolves.toBeTypeOf('string');
    }
  });
});
