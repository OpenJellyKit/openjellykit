import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { allocate, MAX_SUBTOTAL_CENTS, parseItems, splitBill, splitReadout } from './logic';
import { defaultValues } from '@/lib/fields';
import { fields, type Options } from './options';
import { s } from './strings';

const base: Options = {
  ...defaultValues(fields),
  subtotal: 100,
  people: 4,
  tax: 0,
  tip: 0,
  tipOn: 'subtotal',
  rounding: 'cent',
};
const even = (patch: Partial<Options>) => splitBill({ ...base, mode: 'even', ...patch });
const items = (text: string, patch: Partial<Options> = {}) =>
  splitBill({ ...base, mode: 'items', items: text, ...patch });

const fails = (fn: () => unknown, message: string) => {
  expect(fn).toThrow(ToolError);
  expect(fn).toThrow(message);
};

describe('allocate', () => {
  it('splits exactly and gives leftovers to the earliest of equal remainders', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(200, [1, 1, 1])).toEqual([67, 67, 66]);
    expect(allocate(0, [1, 2])).toEqual([0, 0]);
    expect(allocate(5, [])).toEqual([]);
  });

  it('follows the weights and the largest remainders', () => {
    expect(allocate(100, [1, 3])).toEqual([25, 75]);
    // exact parts 16.67, 33.33, 50 → the 0.67 remainder takes the spare unit
    expect(allocate(100, [1, 2, 3])).toEqual([17, 33, 50]);
  });

  it('splits evenly when every weight is zero', () => {
    expect(allocate(10, [0, 0])).toEqual([5, 5]);
  });

  it('always adds up, even for huge totals', () => {
    const weights = [3, 7, 11, 13, 1, 999_999];
    for (const total of [1, 99, 12_345, 4 * MAX_SUBTOTAL_CENTS + 7]) {
      expect(allocate(total, weights).reduce((a, b) => a + b, 0)).toBe(total);
    }
  });
});

describe('even split', () => {
  it('splits a round bill', () => {
    const split = even({ subtotal: 100, people: 4 });
    expect(split.total).toBe(10_000);
    expect(split.shares).toEqual([{ count: 4, food: 2500, extras: 0, pays: 2500 }]);
  });

  it('adds tax and a tip on the pre-tax amount (worked by hand)', () => {
    // 120.00 + 8.875% tax (10.65) + 18% of 120 (21.60) = 152.25; / 4 = 38.0625
    const split = even({ subtotal: 120, people: 4, tax: 8.875, tip: 18 });
    expect([split.tax, split.tip, split.total]).toEqual([1065, 2160, 15_225]);
    expect(split.shares).toEqual([
      { count: 1, food: 3000, extras: 807, pays: 3807 },
      { count: 3, food: 3000, extras: 806, pays: 3806 },
    ]);
  });

  it('tips on the amount after tax when asked', () => {
    // 100 + 10% tax = 110; 20% of 110 = 22
    const split = even({ subtotal: 100, people: 2, tax: 10, tip: 20, tipOn: 'total' });
    expect([split.tax, split.tip, split.total]).toEqual([1000, 2200, 13_200]);
  });

  it('spreads cents that do not divide evenly', () => {
    const split = even({ subtotal: 100, people: 3 });
    expect(split.shares.map((sh) => [sh.count, sh.pays])).toEqual([
      [1, 3334],
      [2, 3333],
    ]);
    expect(split.collected).toBe(10_000);
  });

  it('rounds every share up to a whole unit and reports the surplus', () => {
    const split = even({ subtotal: 100, people: 3, rounding: 'whole' });
    expect(split.shares.every((sh) => sh.pays === 3400)).toBe(true);
    expect(split.collected).toBe(10_200);
    const text = JSON.stringify(
      splitReadout({ ...base, subtotal: 100, people: 3, rounding: 'whole' }),
    );
    expect(text).toContain(s.extraCollected('2.00'));
  });

  it('handles one person and the people limit', () => {
    expect(even({ subtotal: 0.01, people: 1 }).shares).toEqual([
      { count: 1, food: 1, extras: 0, pays: 1 },
    ]);
    const split = even({ subtotal: 1, people: 500 });
    expect(split.shares.reduce((a, sh) => a + sh.count * sh.pays, 0)).toBe(100);
  });

  it('avoids float noise in prices', () => {
    expect(even({ subtotal: 0.29, people: 1 }).subtotal).toBe(29);
    expect(even({ subtotal: 1.005, people: 1, tax: 0 }).subtotal).toBe(101);
  });

  it('rejects impossible input with a message', () => {
    fails(() => even({ subtotal: 0 }), s.enterSubtotal);
    fails(() => even({ subtotal: Number.NaN }), s.enterSubtotal);
    fails(() => even({ subtotal: 0.001 }), s.enterSubtotal);
    fails(() => even({ people: 0 }), s.enterPeople);
    fails(() => even({ people: 2.5 }), s.peopleWhole);
    fails(() => even({ people: 501 }), s.tooManyPeople(500));
    fails(() => even({ tax: -1 }), s.taxRange);
    fails(() => even({ tax: 101 }), s.taxRange);
    fails(() => even({ tip: -5 }), s.tipRange);
    fails(() => even({ tip: Number.POSITIVE_INFINITY }), s.tipRange);
    fails(() => even({ subtotal: 2e9 }), s.tooLarge('1,000,000,000.00'));
  });

  it('accepts the largest bill with the largest charges', () => {
    const split = even({ subtotal: 1e9, people: 7, tax: 100, tip: 100, tipOn: 'total' });
    expect(split.total).toBe(4 * MAX_SUBTOTAL_CENTS);
    expect(split.shares.reduce((a, sh) => a + sh.count * sh.pays, 0)).toBe(split.total);
  });
});

describe('parseItems', () => {
  it('reads names and prices separated by + or spaces, with currency signs', () => {
    expect(parseItems('Sam: 12.50 + 4\nAlex: $18 €2.5\n\n  Priya :.75')).toEqual({
      people: [
        { name: 'Sam', own: 1650 },
        { name: 'Alex', own: 2050 },
        { name: 'Priya', own: 75 },
      ],
      shared: 0,
    });
  });

  it('merges repeated names in any case and collects shared lines', () => {
    expect(parseItems('sam: 1\nShared: 3\nSAM: 2\nshared: 1\r\nJo:')).toEqual({
      people: [
        { name: 'sam', own: 300 },
        { name: 'Jo', own: 0 },
      ],
      shared: 400,
    });
  });

  it('keeps Unicode names and treats __proto__ as an ordinary name', () => {
    const { people } = parseItems('Zoë 👩🏽‍🍳: 10\n李雷: 5\n__proto__: 1\nconstructor: 2');
    expect(people.map((p) => p.name)).toEqual(['Zoë 👩🏽‍🍳', '李雷', '__proto__', 'constructor']);
  });

  it('explains every malformed line', () => {
    fails(() => parseItems(''), s.enterItems);
    fails(() => parseItems('   \n  '), s.enterItems);
    fails(() => parseItems('Sam 12'), s.needsColon(1));
    fails(() => parseItems('Sam: 1\n: 12'), s.needsName(2));
    fails(() => parseItems('Sam: 12,50'), s.hasComma(1, '12,50'));
    fails(() => parseItems('Sam: 1\nAl: 1,200'), s.hasComma(2, '1,200'));
    fails(() => parseItems('Sam: twelve'), s.notAnAmount(1, 'twelve'));
    fails(() => parseItems('Sam: -5'), s.notAnAmount(1, '-5'));
    fails(() => parseItems('Sam: 1e5'), s.notAnAmount(1, '1e5'));
    fails(() => parseItems('Sam: $'), s.notAnAmount(1, '$'));
    fails(() => parseItems('Shared: 10'), s.onlyShared);
    fails(() => parseItems('Sam: 99999999999999999999'), s.tooLarge('1,000,000,000.00'));
  });

  it('refuses more than 500 people', () => {
    const many = Array.from({ length: 501 }, (_, i) => `P${i}: 1`).join('\n');
    fails(() => parseItems(many), s.tooManyPeople(500));
    expect(parseItems(many.split('\n').slice(0, 500).join('\n')).people).toHaveLength(500);
  });
});

describe('split by item', () => {
  it('charges each person their own items when there is no tax or tip', () => {
    const split = items('Sam: 20\nAlex: 10');
    expect(split.shares.map((sh) => [sh.name, sh.pays])).toEqual([
      ['Sam', 2000],
      ['Alex', 1000],
    ]);
  });

  it('shares tax and tip in proportion (worked by hand)', () => {
    // 30 + 10 = 40; tax 10% = 4; tip 15% of 40 = 6; total 50. Sam has 3/4: 37.50, Alex 12.50.
    const split = items('Sam: 30\nAlex: 10', { tax: 10, tip: 15 });
    expect(split.total).toBe(5000);
    expect(split.shares.map((sh) => [sh.food, sh.extras, sh.pays])).toEqual([
      [3000, 750, 3750],
      [1000, 250, 1250],
    ]);
  });

  it('splits shared items evenly before adding tax and tip', () => {
    // Shared 10.01 → 3.34, 3.34, 3.33 (earliest first)
    const split = items('A: 1\nB: 2\nC: 3\nShared: 10.01');
    expect(split.shares.map((sh) => sh.food)).toEqual([434, 534, 633]);
    expect(split.subtotal).toBe(1601);
  });

  it('lets a person with nothing of their own pay only for shared items', () => {
    const split = items('A: 10\nB:\nShared: 4', { tip: 10 });
    expect(split.shares.map((sh) => [sh.food, sh.pays])).toEqual([
      [1200, 1320],
      [200, 220],
    ]);
  });

  it('always adds up and never charges anyone less than their food', () => {
    const text = 'A: 0.01\nB: 7.77\nC: 13.13\nD: 99.99\nShared: 0.05';
    for (const tax of [0, 7.25, 19]) {
      for (const tip of [0, 12.5, 22]) {
        const split = items(text, { tax, tip });
        const paid = split.shares.reduce((a, sh) => a + sh.pays, 0);
        expect(paid).toBe(split.total);
        for (const sh of split.shares) expect(sh.extras).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('rounds each person up separately', () => {
    const split = items('A: 10.10\nB: 9.90', { rounding: 'whole' });
    expect(split.shares.map((sh) => sh.pays)).toEqual([1100, 1000]);
    expect(split.collected).toBe(2100);
  });

  it('rejects a bill of nothing', () => {
    fails(() => items('A: 0\nB: 0'), s.itemsZero);
    fails(() => items('A:'), s.itemsZero);
  });
});

describe('splitReadout', () => {
  it('announces the even share', () => {
    const readout = splitReadout({ ...base, mode: 'even', subtotal: 100, people: 4 });
    expect(readout.summary?.text).toBe(s.eachPays('25.00'));
    expect(readout.sections[0]?.kind === 'stats' && readout.sections[0].stats[0]).toEqual({
      label: s.perPerson,
      value: '25.00',
    });
  });

  it('says when shares differ by a cent', () => {
    const readout = splitReadout({ ...base, mode: 'even', subtotal: 100, people: 3 });
    expect(readout.summary?.text).toBe(s.unevenPays('33.34', '33.33'));
  });

  it('lists every person by name for a split by item', () => {
    const readout = splitReadout({ ...defaultValues(fields), mode: 'items' });
    expect(readout.summary?.text).toBe(s.splitBetween('97.18', s.people(3)));
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows.map((r) => r[0])).toEqual([
      'Sam',
      'Alex',
      'Priya',
    ]);
    expect(JSON.stringify(readout)).toContain(s.proportionalNote);
  });
});
