import { describe, expect, it } from 'vitest';
import { xmlToJson } from '@/engines/xml-json';
import { convert } from './logic';
import type { Options } from './options';
import { s } from './strings';

const defaults: Options = {
  root: 'root',
  unwrap: true,
  prefix: '@',
  textKey: '#text',
  itemName: 'item',
  indent: '2',
  declaration: true,
};

describe('convert', () => {
  it('converts the sample with attributes, repeated items and escaping', () => {
    const result = convert(s.sample, defaults);
    expect(result.output).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<order id="A-1042" status="shipped">',
        '  <customer>',
        '    <name>Zoë Martin</name>',
        '    <email>zoe@example.com</email>',
        '  </customer>',
        '  <item sku="TEA-01">',
        '    <name>Sencha green tea</name>',
        '    <quantity>2</quantity>',
        '    <price>7.5</price>',
        '  </item>',
        '  <item sku="CUP-03">',
        '    <name>Stoneware cup</name>',
        '    <quantity>1</quantity>',
        '    <price>14</price>',
        '  </item>',
        '  <note>Leave at the door &amp; ring twice</note>',
        '  <gift>false</gift>',
        '</order>',
        '',
      ].join('\n'),
    );
    expect(result.summary).toBe('Wrote 14 elements.');
    expect(result.warnings).toEqual([]);
  });

  it('reads back to the same values through the XML to JSON conventions', () => {
    const xml = convert(s.sample, { ...defaults, declaration: false }).output;
    const back = xmlToJson(xml, {
      attributes: 'prefix',
      prefix: '@',
      textKey: '#text',
      text: 'compact',
      arrays: 'repeated',
      detectTypes: true,
      trim: true,
    }).value;
    expect(JSON.parse(JSON.stringify(back))).toEqual(JSON.parse(s.sample));
  });

  it('uses the root element, item name and indent options', () => {
    expect(
      convert('[1, [2]]', {
        ...defaults,
        root: 'data',
        itemName: 'v',
        declaration: false,
        indent: 'tab',
      }).output,
    ).toBe('<data>\n\t<v>1</v>\n\t<v>\n\t\t<v>2</v>\n\t</v>\n</data>\n');
    expect(
      convert('{"a": 1}', { ...defaults, unwrap: false, indent: 'none', declaration: false })
        .output,
    ).toBe('<root><a>1</a></root>');
    expect(
      convert('{"a": {"b": 1}}', { ...defaults, indent: '4', declaration: false }).output,
    ).toBe('<a>\n    <b>1</b>\n</a>\n');
  });

  it('writes prefixed keys as elements when the prefix is empty, and a custom text key', () => {
    expect(
      convert('{"r": {"@id": 1, "$": "t"}}', {
        ...defaults,
        prefix: '',
        textKey: '$',
        declaration: false,
      }).output,
    ).toBe('<r>\n  t\n  <_id>1</_id>\n</r>\n');
  });

  it('warns about renamed keys, replaced characters and long numbers', () => {
    const result = convert('{"r": {"first name": "a\\u0001", "n": 12345678901234567890}}', {
      ...defaults,
      declaration: false,
    });
    expect(result.output).toBe(
      '<r>\n  <first_name>a�</first_name>\n  <n>12345678901234567000</n>\n</r>\n',
    );
    expect(result.warnings).toEqual([
      '1 key was not a valid XML name and was changed, such as “first name” to first_name.',
      '1 character that XML cannot hold was replaced with �.',
      '1 number has more digits than JavaScript keeps exactly, so its last digits may differ. Quote long numbers in the JSON to keep them exact.',
    ]);
  });

  it('reports bad JSON with its position, and bad options', () => {
    let detail: string | undefined;
    try {
      convert('{\n  "a": 1,\n}', defaults);
    } catch (error) {
      expect((error as Error).message).toBe('That is not valid JSON.');
      detail = (error as { detail?: string }).detail;
    }
    expect(detail).toBe('Line 2, column 9.');
    expect(() => convert('{"a":1,"b":2}', { ...defaults, root: 'my root' })).toThrow(
      '“my root” cannot be the name of an XML element.',
    );
    expect(() => convert('[1]', { ...defaults, itemName: '1x' })).toThrow(
      '“1x” cannot be the name of an XML element.',
    );
    expect(() => convert('{}', { ...defaults, textKey: '' })).toThrow(
      'The text key cannot be empty.',
    );
  });

  it('handles empty objects, Unicode and a __proto__ key', () => {
    expect(convert('{}', { ...defaults, declaration: false }).output).toBe('<root/>\n');
    expect(convert('{"名前": "太郎 😀"}', { ...defaults, declaration: false }).output).toBe(
      '<名前>太郎 😀</名前>\n',
    );
    expect(convert('{"r": {"__proto__": 1}}', { ...defaults, declaration: false }).output).toBe(
      '<r>\n  <__proto__>1</__proto__>\n</r>\n',
    );
  });

  it('copes with a large list', () => {
    const json = JSON.stringify({
      rows: { row: Array.from({ length: 20_000 }, (_, i) => ({ i })) },
    });
    const result = convert(json, { ...defaults, indent: 'none' });
    expect(result.summary).toBe('Wrote 40,001 elements.');
  });
});
