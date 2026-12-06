import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { calculate, compare, MAX_SELECTORS, measureLines, measureList, specificity } from './logic';
import { fields } from './options';
import { s } from './strings';

const base = defaultValues(fields);

describe('specificity', () => {
  // The examples of Selectors Level 3, section 9, and Level 4, section 17.
  it.each([
    ['*', [0, 0, 0]],
    ['LI', [0, 0, 1]],
    ['UL LI', [0, 0, 2]],
    ['UL OL+LI', [0, 0, 3]],
    ['H1 + *[REL=up]', [0, 1, 1]],
    ['UL OL LI.red', [0, 1, 3]],
    ['LI.red.level', [0, 2, 1]],
    ['#x34y', [1, 0, 0]],
    ['#s12:not(FOO)', [1, 0, 1]],
    ['.foo :is(.bar, #baz)', [1, 1, 0]],
  ] as const)('%s is %j', (selector, expected) => {
    expect(specificity(selector)).toEqual(expected);
  });

  it('weighs functional pseudo-classes by their argument', () => {
    expect(specificity(':where(#a) p')).toEqual([0, 0, 1]);
    expect(specificity('button:not(.primary, [disabled])')).toEqual([0, 1, 1]);
    expect(specificity('a:has(> img.icon)')).toEqual([0, 1, 2]);
    expect(specificity(':nth-child(2n+1 of .a, #b)')).toEqual([1, 1, 0]);
    expect(specificity(':nth-child(odd)')).toEqual([0, 1, 0]);
    expect(specificity('li:nth-of-type(-n + 3)')).toEqual([0, 1, 1]);
    expect(specificity(':is(:is(:is(#deep)))')).toEqual([1, 0, 0]);
  });

  it('counts pseudo-elements, legacy forms and shadow selectors', () => {
    expect(specificity('a::before')).toEqual([0, 0, 2]);
    expect(specificity('p:first-line')).toEqual([0, 0, 2]);
    expect(specificity('::slotted(span.x)')).toEqual([0, 1, 2]);
    expect(specificity(':host')).toEqual([0, 1, 0]);
    expect(specificity(':host(.dark)')).toEqual([0, 2, 0]);
    expect(specificity('my-el::part(label)')).toEqual([0, 0, 2]);
    expect(specificity('::-webkit-scrollbar-thumb:hover')).toEqual([0, 1, 1]);
  });

  it('reads attributes, namespaces, escapes and Unicode', () => {
    expect(specificity('input[type="checkbox"]:checked + label')).toEqual([0, 2, 2]);
    expect(specificity('a[href$=".pdf" i]')).toEqual([0, 1, 1]);
    expect(specificity('[data-x="a]b,c"]')).toEqual([0, 1, 0]);
    expect(specificity('svg|rect')).toEqual([0, 0, 1]);
    expect(specificity('*|*')).toEqual([0, 0, 0]);
    expect(specificity('[xlink|href]')).toEqual([0, 1, 0]);
    expect(specificity('.\\31 23.a\\:b')).toEqual([0, 2, 0]);
    expect(specificity('.日本語 #ñ')).toEqual([1, 1, 0]);
    expect(specificity('a || td')).toEqual([0, 0, 2]);
  });

  it('counts & as nothing and flags it', () => {
    const [item] = measureList('& > .child');
    expect(item?.specificity).toEqual([0, 1, 0]);
    expect(item?.nesting).toBe(true);
    expect(measureList('.a')[0]?.nesting).toBe(false);
  });

  it('splits a list into its selectors', () => {
    const list = measureList('h1, .title , #main');
    expect(list.map((item) => item.selector)).toEqual(['h1', '.title', '#main']);
    expect(list.map((item) => item.specificity)).toEqual([
      [0, 0, 1],
      [0, 1, 0],
      [1, 0, 0],
    ]);
  });

  it('rejects broken selectors with a message', () => {
    expect(() => specificity('.a >')).toThrow(s.danglingCombinator);
    expect(() => specificity('> .a')).toThrow(s.unexpected('>', 1));
    expect(() => specificity('.a, , .b')).toThrow(s.emptyPart(5));
    expect(() => specificity('a[href')).toThrow(s.unclosed('['));
    expect(() => specificity(':is(.a')).toThrow(s.unclosed('('));
    expect(() => specificity('[x="open]')).toThrow(s.unclosed('"'));
    expect(() => specificity(':nth-child(banana)')).toThrow(s.invalidNth('banana'));
    expect(() => specificity('.a + + .b')).toThrow(s.unexpected('+', 6));
    expect(() => specificity('a$')).toThrow(s.unexpected('$', 2));
    expect(() => specificity('.')).toThrow(s.unexpectedEnd);
    expect(() => specificity(':has()')).toThrow(s.emptyPart(6));
    expect(() => specificity('a/b')).toThrow(s.unexpected('/', 2));
    expect(specificity('.😀')).toEqual([0, 1, 0]);
  });

  it('refuses nesting deep enough to overflow the stack', () => {
    expect(() => specificity(':is('.repeat(100) + 'a' + ')'.repeat(100))).toThrow(s.tooDeep);
  });

  it('stays fast on a long hostile line', () => {
    const started = Date.now();
    expect(specificity('.a'.repeat(5000))).toEqual([0, 5000, 0]);
    expect(() => specificity('[x="' + '\\'.repeat(9999))).toThrow();
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('compare', () => {
  it('orders by A, then B, then C', () => {
    expect(compare([1, 0, 0], [0, 99, 99])).toBeGreaterThan(0);
    expect(compare([0, 1, 0], [0, 0, 99])).toBeGreaterThan(0);
    expect(compare([0, 1, 2], [0, 1, 2])).toBe(0);
  });
});

describe('measureLines', () => {
  it('skips blank lines and records errors by line', () => {
    const result = measureLines('\n.a\n\n.b >\n#c\n');
    expect(result.measured.map((item) => item.selector)).toEqual(['.a', '#c']);
    expect(result.errors).toEqual([{ line: 4, text: '.b >', message: s.danglingCombinator }]);
  });

  it('caps the number of selectors', () => {
    expect(() => measureLines('a,'.repeat(MAX_SELECTORS) + 'a')).toThrow(s.tooMany(MAX_SELECTORS));
  });
});

describe('calculate', () => {
  it('names the winner and ranks the rest', () => {
    const readout = calculate({ ...base, selectors: '.a .b\n#x\np' });
    expect(readout.summary?.text).toBe(s.winner('#x', '(1, 0, 0)'));
    const table = readout.sections[0];
    expect(table?.kind === 'table' && table.rows.map((row) => row[0])).toEqual([
      '#x',
      '.a .b',
      'p',
    ]);
  });

  it('keeps the written order when asked', () => {
    const readout = calculate({ ...base, selectors: '.a .b\n#x\np', order: 'input' });
    const table = readout.sections[0];
    expect(table?.kind === 'table' && table.rows.map((row) => row[0])).toEqual([
      '.a .b',
      '#x',
      'p',
    ]);
  });

  it('reports a tie and a single selector', () => {
    expect(calculate({ ...base, selectors: '.a\n[b]' }).summary?.text).toBe(s.tie(2, '(0, 1, 0)'));
    expect(calculate({ ...base, selectors: 'p' }).summary?.text).toBe(s.single('p', '(0, 0, 1)'));
  });

  it('handles empty input and all-invalid input', () => {
    expect(calculate({ ...base, selectors: '  \n ' }).summary?.text).toBe(s.empty);
    expect(() => calculate({ ...base, selectors: '.a >' })).toThrow(
      s.lineError(1, '.a >', s.danglingCombinator),
    );
  });

  it('works on the sample', () => {
    const readout = calculate(base);
    expect(readout.summary?.tone).toBe('ok');
    expect(
      readout.sections.some((section) => section.kind === 'note' && section.tone === 'danger'),
    ).toBe(false);
  });
});

describe('review probes', () => {
  it.each([
    ['#a#b', [2, 0, 0]],
    [':not(#a, .b)', [1, 0, 0]],
    ['li:nth-child(2n+1 of .x#y)', [1, 2, 1]],
    ['::slotted(.a)', [0, 1, 1]],
    [':host(.a)', [0, 2, 0]],
    [':host', [0, 1, 0]],
    ['a:where(#x) b', [0, 0, 2]],
    ['svg|rect', [0, 0, 1]],
    ['*|*', [0, 0, 0]],
    ['[data-x|="en"]', [0, 1, 0]],
    ['input:not([type="a,b"])', [0, 1, 1]],
    ['a:hover::before', [0, 1, 2]],
    ['.a\\:b', [0, 1, 0]],
    ['#\\31 23', [1, 0, 0]],
    [':has(> img, + p)', [0, 0, 1]],
    ['::part(label)', [0, 0, 1]],
    [':is(:where(#a), .b)', [0, 1, 0]],
    ['.café #日本', [1, 1, 0]],
    [':nth-child(-n + 3)', [0, 1, 0]],
    ['a:not(.a):not(.b)', [0, 2, 1]],
    ['col || td', [0, 0, 2]],
  ] as const)('%s', (selector, expected) => {
    expect(specificity(selector)).toEqual(expected);
  });

  it('measures a very long compound quickly and refuses absurd nesting', () => {
    const started = Date.now();
    expect(specificity('.a'.repeat(5000))).toEqual([0, 5000, 0]);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(() => specificity(':is('.repeat(40) + 'a' + ')'.repeat(40))).toThrow(s.tooDeep);
  });

  it('rejects broken selectors', () => {
    for (const bad of ['div > > p', '.', '#', 'a[', ':nth-child(x)', 'a,', '>']) {
      expect(() => specificity(bad)).toThrow();
    }
  });
});
