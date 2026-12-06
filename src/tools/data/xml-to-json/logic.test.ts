import { describe, expect, it } from 'vitest';
import { convert } from './logic';
import type { Options } from './options';
import { s } from './strings';

const defaults: Options = {
  attributes: 'prefix',
  prefix: '@',
  textKey: '#text',
  text: 'compact',
  arrays: 'repeated',
  detectTypes: false,
  trim: true,
  indent: '2',
};

describe('convert', () => {
  it('converts the sample to the JSON a reader would expect', () => {
    const result = convert(s.sample, { ...defaults, detectTypes: true });
    expect(JSON.parse(result.output)).toEqual({
      library: {
        '@city': 'Lyon',
        book: [
          {
            '@id': 'b1',
            '@available': true,
            title: 'Le Petit Prince',
            author: 'Antoine de Saint-Exupéry',
            year: 1943,
            tag: ['fable', 'classic'],
          },
          {
            '@id': 'b2',
            '@available': false,
            title: 'Les Misérables',
            author: 'Victor Hugo',
            year: 1862,
            price: { '@currency': 'EUR', '#text': 12.9 },
            tag: 'novel',
          },
        ],
      },
    });
    expect(result.summary).toBe('Converted 13 elements.');
    expect(result.warnings).toEqual([]);
  });

  it('indents with two or four spaces, or minifies', () => {
    expect(convert('<a><b>1</b></a>', defaults).output).toBe('{\n  "a": {\n    "b": "1"\n  }\n}');
    expect(convert('<a>1</a>', { ...defaults, indent: '4' }).output).toBe('{\n    "a": "1"\n}');
    expect(convert('<a><b>1</b></a>', { ...defaults, indent: 'min' }).output).toBe(
      '{"a":{"b":"1"}}',
    );
  });

  it('passes every option to the engine', () => {
    const doc = '<a id="1"> x <b>2</b></a>';
    const out = (options: Partial<Options>) =>
      JSON.parse(convert(doc, { ...defaults, ...options }).output) as unknown;
    expect(out({})).toEqual({ a: { '@id': '1', b: '2', '#text': 'x' } });
    expect(out({ attributes: 'group' })).toEqual({
      a: { '@attributes': { id: '1' }, b: '2', '#text': 'x' },
    });
    expect(out({ attributes: 'drop', textKey: '_' })).toEqual({ a: { b: '2', _: 'x' } });
    expect(out({ prefix: '-' })).toEqual({ a: { '-id': '1', b: '2', '#text': 'x' } });
    expect(out({ arrays: 'always', detectTypes: true })).toEqual({
      a: { '@id': 1, b: [2], '#text': 'x' },
    });
    expect(out({ text: 'always' })).toEqual({
      a: { '@id': '1', b: { '#text': '2' }, '#text': 'x' },
    });
    expect(out({ trim: false })).toEqual({ a: { '@id': '1', b: '2', '#text': ' x ' } });
  });

  it('warns about entities it kept as written', () => {
    const result = convert('<!DOCTYPE a [<!ENTITY e "x">]><a>&e;</a>', defaults);
    expect(JSON.parse(result.output)).toEqual({ a: '&e;' });
    expect(result.warnings).toEqual([
      '1 reference to entities the DOCTYPE defines was kept as written, such as &name;.',
    ]);
  });

  it('keeps Unicode text and names', () => {
    expect(JSON.parse(convert('<名>Ωmega 😀</名>', defaults).output)).toEqual({ 名: 'Ωmega 😀' });
  });

  it('reports errors in words', () => {
    expect(() => convert('<a>', defaults)).toThrow(
      'The element <a> opened on line 1 is never closed.',
    );
    expect(() => convert('   ', defaults)).toThrow();
    expect(() => convert('<a/>', { ...defaults, textKey: '' })).toThrow(
      'The text key cannot be empty.',
    );
  });

  it('copes with a large document', () => {
    const items = Array.from({ length: 20_000 }, (_, i) => `<item n="${i}">v${i}</item>`).join('');
    const result = convert(`<list>${items}</list>`, { ...defaults, indent: 'min' });
    const parsed = JSON.parse(result.output) as { list: { item: unknown[] } };
    expect(parsed.list.item).toHaveLength(20_000);
    expect(parsed.list.item[19_999]).toEqual({ '@n': '19999', '#text': 'v19999' });
  });
});
