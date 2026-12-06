import { describe, expect, it } from 'vitest';
import type { ReadoutSection } from '@/lib/readout';
import type { Context } from './evaluate';
import {
  accumulate,
  calculate,
  combinations,
  display,
  evaluate,
  factorial,
  modulo,
  permutations,
  storable,
  tryResult,
} from './logic';
import type { Inputs } from './options';
import { s } from './strings';

const deg: Context = { angle: 'deg', registers: { a: 0, b: 0, c: 0, m: 0 } };
const rad: Context = { ...deg, angle: 'rad' };
const run = (expression: string, context = deg) => evaluate(expression, context);
const shown = (expression: string, context = deg) => display(run(expression, context));

describe('arithmetic and precedence', () => {
  it('follows the usual order of operations', () => {
    expect(run('1 + 2 * 3')).toBe(7);
    expect(run('(1 + 2) * 3')).toBe(9);
    expect(run('10 - 4 - 3')).toBe(3);
    expect(run('2 ^ 3 ^ 2')).toBe(512);
    expect(run('-2^2')).toBe(-4);
    expect(run('2^-1')).toBe(0.5);
    expect(run('2**10')).toBe(1024);
    expect(run('100 / 10 / 5')).toBe(2);
    expect(run('3!^2')).toBe(36);
    expect(run('--3')).toBe(3);
  });

  it('multiplies by juxtaposition', () => {
    expect(run('2(3 + 4)')).toBe(14);
    expect(run('(1 + 1)(2 + 2)')).toBe(8);
    expect(run('2pi')).toBeCloseTo(2 * Math.PI, 15);
    expect(shown('2 sin(30)')).toBe('1');
    expect(run('3√4')).toBe(6);
    expect(run('2e')).toBeCloseTo(2 * Math.E, 15);
  });

  it('reads numbers in every written form', () => {
    expect(run('.5 + 1.')).toBe(1.5);
    expect(run('1e3')).toBe(1000);
    expect(run('2.5E-3')).toBe(0.0025);
  });

  it('accepts typographic operators and whitespace', () => {
    expect(run('6 × 7')).toBe(42);
    expect(run('84 ÷ 2')).toBe(42);
    expect(run('50 − 8')).toBe(42);
    expect(run('6·7')).toBe(42);
    expect(run('\t 6 *\n 7 ')).toBe(42);
    expect(run('π')).toBe(Math.PI);
  });

  it('takes names in any case', () => {
    expect(run('SIN(90)')).toBe(1);
    expect(run('NCR(5, 2)')).toBe(10);
    expect(run('Pi')).toBe(Math.PI);
  });

  it('hides binary noise in what it shows', () => {
    expect(shown('0.1 + 0.2')).toBe('0.3');
    expect(shown('1 / 3')).toBe('0.333333333333');
    expect(shown('sqrt(2)^2')).toBe('2');
  });
});

describe('modulo', () => {
  it('takes the sign of the divisor', () => {
    expect(modulo(7, 3)).toBe(1);
    expect(modulo(-7, 3)).toBe(2);
    expect(modulo(7, -3)).toBe(-2);
    expect(modulo(6, 3)).toBe(0);
    expect(run('17 mod 5')).toBe(2);
    expect(run('2 * 9 mod 5')).toBe(3);
  });

  it('refuses a zero divisor', () => {
    expect(() => run('5 mod 0')).toThrow(s.divideByZero);
  });
});

describe('trigonometry', () => {
  it('gives exact values at whole quarter turns in degrees', () => {
    expect(run('sin(180)')).toBe(0);
    expect(run('cos(90)')).toBe(0);
    expect(run('sin(-90)')).toBe(-1);
    expect(run('cos(360000)')).toBe(1);
    expect(run('tan(180)')).toBe(0);
    expect(shown('sin(30)')).toBe('0.5');
    expect(shown('tan(45)')).toBe('1');
  });

  it('works in radians, with exact quarter turns of π', () => {
    expect(run('sin(pi)', rad)).toBe(0);
    expect(run('cos(pi / 2)', rad)).toBe(0);
    expect(run('sin(1)', rad)).toBe(Math.sin(1));
    expect(() => run('tan(pi / 2)', rad)).toThrow(s.tanUndefined);
  });

  it('refuses the tangent of 90°', () => {
    expect(() => run('tan(90)')).toThrow(s.tanUndefined);
    expect(() => run('tan(-270)')).toThrow(s.tanUndefined);
  });

  it('returns inverse functions in the chosen unit', () => {
    expect(shown('asin(0.5)')).toBe('30');
    expect(shown('acos(0)')).toBe('90');
    expect(shown('atan(1)')).toBe('45');
    expect(run('atan(1)', rad)).toBe(Math.PI / 4);
    expect(() => run('asin(2)')).toThrow(s.noRealResult('asin'));
  });

  it('evaluates hyperbolic functions, which ignore the angle unit', () => {
    expect(run('sinh(0)')).toBe(0);
    expect(run('cosh(0)')).toBe(1);
    expect(shown('sinh(1)')).toBe('1.17520119364');
    expect(shown('tanh(0.5)')).toBe('0.46211715726');
    expect(run('asinh(sinh(2))')).toBeCloseTo(2, 14);
    expect(run('acosh(1)')).toBe(0);
    expect(run('atanh(0)')).toBe(0);
    expect(run('sinh(1)', rad)).toBe(run('sinh(1)', deg));
    expect(() => run('acosh(0.5)')).toThrow(s.noRealResult('acosh'));
    expect(() => run('atanh(1)')).toThrow(s.noRealResult('atanh'));
    expect(() => run('cosh(1000)')).toThrow(s.tooLarge);
  });
});

describe('counting', () => {
  it('matches known combinations and permutations', () => {
    expect(combinations(5, 2)).toBe(10);
    expect(combinations(52, 5)).toBe(2_598_960);
    expect(combinations(10, 0)).toBe(1);
    expect(combinations(10, 10)).toBe(1);
    expect(combinations(3, 5)).toBe(0);
    expect(combinations(50, 25)).toBe(126_410_606_437_752);
    expect(permutations(5, 2)).toBe(20);
    expect(permutations(10, 10)).toBe(3_628_800);
    expect(permutations(4, 0)).toBe(1);
    expect(permutations(2, 3)).toBe(0);
  });

  it('shows exact whole numbers in full', () => {
    expect(shown('nCr(50, 25)')).toBe('126410606437752');
    expect(shown('nPr(20, 5)')).toBe('1860480');
  });

  it('handles huge counts and refuses impossible ones', () => {
    expect(combinations(1_000_000, 2)).toBe(499_999_500_000);
    expect(() => combinations(100_000, 50_000)).toThrow(s.tooLarge);
    expect(() => permutations(1000, 500)).toThrow(s.tooLarge);
    expect(() => run('nCr(5.5, 2)')).toThrow(s.countingWhole('nCr'));
    expect(() => run('nPr(-1, 0)')).toThrow(s.countingWhole('nPr'));
  });

  it('computes factorials to 170', () => {
    expect(factorial(0)).toBe(1);
    expect(factorial(5)).toBe(120);
    expect(run('10!')).toBe(3_628_800);
    expect(shown('20!')).toBe('2.43290200818e18');
    expect(factorial(170)).toBeGreaterThan(7.25e306);
    expect(() => factorial(171)).toThrow(s.factorialWhole);
    expect(() => run('(-1)!')).toThrow(s.factorialWhole);
    expect(() => run('2.5!')).toThrow(s.factorialWhole);
  });
});

describe('roots, logarithms and powers', () => {
  it('computes known values', () => {
    expect(run('sqrt(144)')).toBe(12);
    expect(run('√(81)')).toBe(9);
    expect(run('cbrt(-27)')).toBe(-3);
    expect(run('root(-8, 3)')).toBe(-2);
    expect(run('root(16, 4)')).toBe(2);
    expect(run('ln(e)')).toBe(1);
    expect(run('log(1000)')).toBe(3);
    expect(shown('log(8, 2)')).toBe('3');
    expect(run('log2(1024)')).toBe(10);
    expect(run('exp(0)')).toBe(1);
    expect(run('abs(-3) + floor(2.7) + ceil(2.1) + round(2.5)')).toBe(11);
  });

  it('refuses values with no real result', () => {
    expect(() => run('sqrt(-1)')).toThrow(s.noRealResult('sqrt'));
    expect(() => run('√-4')).toThrow(s.noRealResult('√'));
    expect(() => run('root(-16, 4)')).toThrow(s.noRealResult('root'));
    expect(() => run('root(8, 0)')).toThrow(s.rootDegree);
    expect(() => run('ln(0)')).toThrow(s.noRealResult('ln'));
    expect(() => run('log(-5)')).toThrow(s.noRealResult('log'));
    expect(() => run('log(5, 1)')).toThrow(s.logBase);
    expect(() => run('(-8)^(1/3)')).toThrow(s.noRealResult('^'));
  });

  it('refuses division by zero and overflow', () => {
    expect(() => run('1 / 0')).toThrow(s.divideByZero);
    expect(() => run('1 / (2 - 2)')).toThrow(s.divideByZero);
    expect(() => run('0^-1')).toThrow(s.divideByZero);
    expect(() => run('10^400')).toThrow(s.tooLarge);
    expect(() => run('exp(1000)')).toThrow(s.tooLarge);
    expect(() => run('1e400')).toThrow(s.tooLarge);
  });
});

describe('memory registers', () => {
  const context: Context = { angle: 'deg', registers: { a: 2, b: -3, c: 0.5, m: 10 } };

  it('reads A, B, C and M by name', () => {
    expect(run('A + B + C + M', context)).toBe(9.5);
    expect(run('2A', context)).toBe(4);
    expect(run('a * m', context)).toBe(20);
  });

  it('stores and accumulates without binary noise', () => {
    expect(storable(0.1 + 0.2)).toBe(0.3);
    expect(storable(Math.PI)).toBe(3.14159265358979);
    expect(storable(Number.NaN)).toBe(0);
    expect(accumulate(accumulate(accumulate(0, 0.1, 1), 0.1, 1), 0.1, 1)).toBe(0.3);
    expect(accumulate(5, 2, -1)).toBe(3);
    expect(accumulate(Number.NaN, 2, 1)).toBe(2);
  });
});

describe('errors people will meet', () => {
  it('explains incomplete and malformed input', () => {
    expect(() => run('')).toThrow(s.incomplete);
    expect(() => run('   ')).toThrow(s.incomplete);
    expect(() => run('2 +')).toThrow(s.incomplete);
    expect(() => run('(2 + 3')).toThrow(s.missingClose);
    expect(() => run('sin(30')).toThrow(s.missingClose);
    expect(() => run('2 + 3)')).toThrow(s.unexpected(')', 6));
    expect(() => run('2 3')).toThrow(s.unexpected('3', 3));
    expect(() => run('2 $ 3')).toThrow(s.unexpected('$', 3));
    expect(() => run('2 + 😀')).toThrow(s.unexpected('😀', 5));
    expect(() => run('2 × ٣')).toThrow(s.unexpected('٣', 5));
    expect(() => run('50%')).toThrow(s.percentSign);
  });

  it('explains names it does not know or that are misused', () => {
    expect(() => run('foo(2)')).toThrow(s.unknownName('foo'));
    expect(() => run('__proto__')).toThrow(s.unknownName('__proto__'));
    expect(() => run('constructor(1)')).toThrow(s.unknownName('constructor'));
    expect(() => run('toString')).toThrow(s.unknownName('toString'));
    expect(() => run('sin 30')).toThrow(s.needsBrackets('sin'));
    expect(() => run('nCr(5)')).toThrow(s.argumentCount('nCr', s.twoValues));
    expect(() => run('sin(1, 2)')).toThrow(s.argumentCount('sin', s.oneValue));
    expect(() => run('log()')).toThrow(s.argumentCount('log', s.oneOrTwoValues));
    expect(() => run('mod 3')).toThrow(s.unknownName('mod'));
  });

  it('refuses expressions that are too long or too deep', () => {
    expect(() => run('1+'.repeat(250) + '1')).toThrow(s.tooLong(500));
    expect(run('1+'.repeat(249) + '1')).toBe(250);
    expect(() => run('('.repeat(240) + '1' + ')'.repeat(240))).toThrow(s.tooDeep);
    expect(() => run('-'.repeat(300) + '1')).toThrow(s.tooDeep);
    expect(run('('.repeat(100) + '1' + ')'.repeat(100))).toBe(1);
  });
});

describe('display', () => {
  it('switches to exponent form only for very large or small values', () => {
    expect(display(0)).toBe('0');
    expect(display(-0.25)).toBe('-0.25');
    expect(display(123456789012345)).toBe('123456789012345');
    expect(display(1e15)).toBe('1e15');
    expect(display(1.5e-10)).toBe('1.5e-10');
    expect(display(0.000001)).toBe('0.000001');
    expect(display(Infinity)).toBe('–');
    expect(run('-0 * 5')).toBe(0);
  });
});

describe('calculate', () => {
  const base: Inputs = {
    expression: '2 × sin(30) + nCr(10, 3)',
    angle: 'deg',
    a: 0,
    b: 0,
    c: 0,
    m: 0,
  };

  it('evaluates the sample to 121', () => {
    const readout = calculate(base);
    const stats = readout.sections[0] as Extract<ReadoutSection, { kind: 'stats' }>;
    expect(stats.stats[0]?.value).toBe('121');
  });

  it('shows a hint, not an error, for an empty expression', () => {
    expect(calculate({ ...base, expression: '  ' }).sections[0]).toMatchObject({
      kind: 'note',
      text: s.empty,
    });
    expect(tryResult({ ...base, expression: '' })).toBeNull();
  });

  it('gives null from tryResult for an expression it cannot read', () => {
    expect(tryResult({ ...base, expression: '2 +' })).toBeNull();
    expect(tryResult({ ...base, expression: 'A * 3', a: 4 })).toBe(12);
  });

  it('throws the reason for a bad expression', () => {
    expect(() => calculate({ ...base, expression: '1/0' })).toThrow(s.divideByZero);
  });
});

describe('small angles in radians', () => {
  it('are not rounded to a quarter turn', () => {
    expect(run('sin(1e-13)', rad)).toBe(Math.sin(1e-13));
    expect(run('tan(1e-12)', rad)).toBe(Math.tan(1e-12));
    expect(run('sin(-1e-300)', rad)).toBe(-1e-300);
    expect(run('sin(pi + 1e-10)', rad)).toBeCloseTo(-1e-10, 15);
    expect(run('cos(pi / 2 + 1e-11)', rad)).toBeCloseTo(-1e-11, 15);
  });

  it('still gives exact values at multiples of π/2', () => {
    expect(run('sin(0)', rad)).toBe(0);
    expect(run('sin(1000 * pi)', rad)).toBe(0);
    expect(run('cos(3 * pi / 2)', rad)).toBe(0);
    expect(() => run('tan(-pi / 2)', rad)).toThrow(s.tanUndefined);
  });
});

describe('hostile input', () => {
  it('reads or refuses it cleanly', () => {
    expect(run('2^-2')).toBe(0.25);
    expect(run('-3!')).toBe(-6);
    expect(run('1!!!!!!!!!!')).toBe(1);
    expect(() => run('constructor')).toThrow(s.unknownName('constructor'));
    expect(() => run('__proto__')).toThrow(s.unknownName('__proto__'));
    expect(() => run('toString(1)')).toThrow(s.unknownName('toString'));
    expect(() => run('1.2.3')).toThrow(s.unexpected('.3', 4));
    expect(() => run('😀')).toThrow(s.unexpected('😀', 1));
    expect(() => run('('.repeat(240) + '1' + ')'.repeat(240))).toThrow(s.tooDeep);
    expect(() => run('2^'.repeat(240) + '2')).toThrow();
    const billion = BigInt(1e9);
    const exact = (billion * (billion - BigInt(1)) * (billion - BigInt(2))) / BigInt(6);
    expect(run('nCr(1000000000, 3)')).toBe(Number(exact));
    expect(() => run('nCr(100000, 50000)')).toThrow(s.tooLarge);
    expect(() => run('nPr(1e15, 1e15)')).toThrow(s.tooLarge);
  });
});
