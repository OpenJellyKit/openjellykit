import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { suggest, suggestHashtags, toTag } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = { maxCount: 10, letterCase: 'camel', phrases: true, separator: 'space' };
const run = (text: string, options: Partial<Options> = {}) =>
  suggestHashtags(text, { ...base, ...options }).output;

describe('suggestHashtags', () => {
  it('ranks keywords by how often they appear, ignoring everyday words', () => {
    expect(run('Garlic and onions. More garlic for the garlic bread, and onions too.')).toBe(
      '#Garlic #Onions #Bread',
    );
  });

  it('suggests a repeated two-word phrase when asked', () => {
    const text = 'Leaf mould is easy. Make leaf mould in a bag. Leaf mould feeds the soil.';
    expect(run(text)).toBe('#LeafMould #Leaf #Mould #Easy #Bag #Feeds #Soil');
    expect(run(text, { phrases: false })).toBe('#Leaf #Mould #Easy #Bag #Feeds #Soil');
  });

  it('does not pair words across punctuation', () => {
    expect(suggest('Leaf, mould. Leaf; mould.', true).suggestions.map((x) => x.words)).toEqual([
      ['Leaf'],
      ['mould'],
    ]);
  });

  it('writes lower case and new lines', () => {
    expect(
      run('Leaf mould here. Leaf mould there.', { letterCase: 'lower', separator: 'line' }),
    ).toBe('#leafmould\n#leaf\n#mould');
  });

  it('keeps to the count, between 1 and 30', () => {
    const words = Array.from({ length: 50 }, (_, i) => `word${i}`).join(' ');
    expect(run(words, { maxCount: 3 }).split(' ')).toHaveLength(3);
    expect(run(words, { maxCount: 0 }).split(' ')).toHaveLength(1);
    expect(run(words, { maxCount: 999 }).split(' ')).toHaveLength(30);
  });

  it('leaves out tags already in the draft and says so', () => {
    const result = suggestHashtags('Sourdough starter tips #sourdough #Baking baking bread', base);
    expect(result.output).toBe('#Starter #Tips #Bread');
    expect(result.notice.text).toBe(s.madeWithExisting(3, 2));
  });

  it('ignores links, e-mail addresses and mentions', () => {
    expect(
      run(
        'Read https://example.com/gardening-tips or mail hello@example.com, says @gardener. Compost.',
      ),
    ).toBe('#Compost #Read #Mail');
  });

  it('handles accents, other scripts and possessives', () => {
    expect(run('Café crème au café. Crème brûlée.')).toBe('#Café #Crème #Brûlée');
    expect(run('Москва зимой. Москва летом.')).toBe('#Москва #Зимой #Летом');
    expect(run('Sam’s garden and Sam’s shed')).toBe('#Sam #Garden #Shed');
  });

  it('skips numbers and short words', () => {
    expect(run('2026 is 42 cm ok go garden')).toBe('#Garden');
  });

  it('refuses a draft with no keywords', () => {
    expect(() => run('')).toThrow(ToolError);
    expect(() => run('and the of it is')).toThrow(s.noKeywords);
    expect(() => run('123 456 #tag @me')).toThrow(s.noKeywords);
  });

  it('is safe with prototype names and fast on a long draft', () => {
    expect(run('__proto__ constructor constructor toString')).toBe('#Constructor #ToString #Proto');
    const big = 'Garden compost soil worms. '.repeat(40_000);
    const start = performance.now();
    expect(run(big, { maxCount: 2 })).toBe('#GardenCompost #CompostSoil');
    expect(performance.now() - start).toBeLessThan(3000);
  });
});

describe('toTag', () => {
  it('capitalises each word and drops apostrophes', () => {
    expect(toTag({ words: ['don’t', 'stop'], count: 1, score: 1, first: 0 }, 'camel')).toBe(
      '#DontStop',
    );
    expect(toTag({ words: ['iPhone'], count: 1, score: 1, first: 0 }, 'camel')).toBe('#IPhone');
    expect(toTag({ words: ['Ärger'], count: 1, score: 1, first: 0 }, 'lower')).toBe('#ärger');
  });
});
