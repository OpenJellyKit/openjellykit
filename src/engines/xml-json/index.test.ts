import { describe, expect, it } from 'vitest';
import {
  isXmlName,
  jsonToXml,
  toXmlName,
  typedValue,
  xmlToJson,
  type JsonToXmlOptions,
  type XmlToJsonOptions,
} from './index';

const toJson: XmlToJsonOptions = {
  attributes: 'prefix',
  prefix: '@',
  textKey: '#text',
  text: 'compact',
  arrays: 'repeated',
  detectTypes: false,
  trim: true,
};

const toXml: JsonToXmlOptions = {
  root: 'root',
  unwrap: true,
  prefix: '@',
  textKey: '#text',
  itemName: 'item',
  indent: '  ',
  declaration: false,
};

const json = (xml: string, options: Partial<XmlToJsonOptions> = {}) =>
  JSON.parse(JSON.stringify(xmlToJson(xml, { ...toJson, ...options }).value)) as unknown;
const xml = (value: unknown, options: Partial<JsonToXmlOptions> = {}) =>
  jsonToXml(value, { ...toXml, ...options }).xml;

describe('typedValue', () => {
  it('types plain numbers and booleans only', () => {
    expect(typedValue('42')).toBe(42);
    expect(typedValue('-1.5e3')).toBe(-1500);
    expect(typedValue('true')).toBe(true);
    expect(typedValue('false')).toBe(false);
    for (const text of ['007', 'True', '1,000', '+1', '', '1234567890123456', '-0', 'NaN']) {
      expect(typedValue(text), text).toBe(text);
    }
  });

  it('keeps text whose number would underflow to zero', () => {
    expect(typedValue('1e-400')).toBe('1e-400');
    expect(typedValue('-2.5e-999')).toBe('-2.5e-999');
    expect(typedValue('0e-400')).toBe(0);
    expect(typedValue('0.000')).toBe(0);
  });
});

describe('xmlToJson', () => {
  const book = '<book id="7" lang="en"><title>Dune</title><author>Frank Herbert</author></book>';

  it('turns elements into keys and attributes into prefixed keys', () => {
    expect(json(book)).toEqual({
      book: { '@id': '7', '@lang': 'en', title: 'Dune', author: 'Frank Herbert' },
    });
  });

  it('groups, drops or renames attributes', () => {
    expect(json(book, { attributes: 'group' })).toEqual({
      book: { '@attributes': { id: '7', lang: 'en' }, title: 'Dune', author: 'Frank Herbert' },
    });
    expect(json(book, { attributes: 'drop' })).toEqual({
      book: { title: 'Dune', author: 'Frank Herbert' },
    });
    expect(json('<a x="1"/>', { prefix: '' })).toEqual({ a: { x: '1' } });
    expect(json('<a x="1"/>', { prefix: '_' })).toEqual({ a: { _x: '1' } });
  });

  it('makes repeated elements a list, or every element a list', () => {
    const list = '<list><item>a</item><item>b</item><other>c</other></list>';
    expect(json(list)).toEqual({ list: { item: ['a', 'b'], other: 'c' } });
    expect(json(list, { arrays: 'always' })).toEqual({ list: { item: ['a', 'b'], other: ['c'] } });
    expect(json('<l><i>1</i><i>2</i><i>3</i></l>')).toEqual({ l: { i: ['1', '2', '3'] } });
  });

  it('puts text beside attributes or children under the text key', () => {
    expect(json('<price currency="EUR">9.50</price>')).toEqual({
      price: { '@currency': 'EUR', '#text': '9.50' },
    });
    expect(json('<p>Hello <b>world</b> again</p>')).toEqual({
      p: { '#text': 'Hello again', b: 'world' },
    });
    expect(json('<p>x</p>', { text: 'always', textKey: '$' })).toEqual({ p: { $: 'x' } });
    expect(json('<p/>', { text: 'always' })).toEqual({ p: { '#text': '' } });
    expect(json('<p/>')).toEqual({ p: '' });
  });

  it('detects numbers and booleans in text and attributes when asked', () => {
    const doc = '<r n="3"><a>42</a><b>true</b><zip>02134</zip><c>2.50</c></r>';
    expect(json(doc, { detectTypes: true })).toEqual({
      r: { '@n': 3, a: 42, b: true, zip: '02134', c: 2.5 },
    });
    expect(json(doc)).toEqual({ r: { '@n': '3', a: '42', b: 'true', zip: '02134', c: '2.50' } });
  });

  it('expands predefined entities and character references', () => {
    expect(json('<t a="&quot;q&quot;">&lt;b&gt; &amp; &#233; &#x1F600; &apos;</t>')).toEqual({
      t: { '@a': '"q"', '#text': "<b> & é 😀 '" },
    });
  });

  it('keeps entities a DOCTYPE defines as written, and counts them', () => {
    const doc = '<!DOCTYPE t [<!ENTITY co "Example Ltd">]><t>&co; and &co;</t>';
    const result = xmlToJson(doc, toJson);
    expect(result.value).toEqual({ t: '&co; and &co;' });
    expect(result.customEntities).toBe(2);
  });

  it('keeps CDATA exactly', () => {
    expect(json('<c><![CDATA[<b>&amp;</b>]]></c>')).toEqual({ c: '<b>&amp;</b>' });
  });

  it('trims text unless asked not to, and normalises line endings', () => {
    expect(json('<t>  a\r\nb  </t>')).toEqual({ t: 'a\nb' });
    expect(json('<t>  a\r\nb  </t>', { trim: false })).toEqual({ t: '  a\nb  ' });
  });

  it('normalises whitespace in attribute values as XML parsers do', () => {
    expect(json('<t a="x\ny\tz" b="x&#10;y"/>')).toEqual({ t: { '@a': 'x y z', '@b': 'x\ny' } });
  });

  it('handles Unicode names and a key called __proto__', () => {
    expect(json('<名前>太郎</名前>')).toEqual({ 名前: '太郎' });
    const result = xmlToJson('<r><__proto__>x</__proto__></r>', toJson);
    expect(JSON.stringify(result.value)).toBe('{"r":{"__proto__":"x"}}');
  });

  it('ignores comments, processing instructions and the declaration', () => {
    expect(json('<?xml version="1.0"?><!-- c --><r><?pi x?><a>1</a><!-- d --></r>')).toEqual({
      r: { a: '1' },
    });
  });

  it('counts elements', () => {
    expect(xmlToJson(book, toJson).elements).toBe(3);
  });

  it('reports XML that is not well formed with its position', () => {
    let caught: unknown;
    try {
      xmlToJson('<a>\n<b></a>', toJson);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(Error);
    expect((caught as { name: string }).name).toBe('ToolError');
    expect((caught as { detail?: string }).detail).toMatch(/^Line 2, column \d+$/);
    expect(() => xmlToJson('', toJson)).toThrow('There is no XML here yet.');
  });

  it('refuses nesting deeper than the limit instead of overflowing', () => {
    const deep = `${'<a>'.repeat(1002)}${'</a>'.repeat(1002)}`;
    expect(() => xmlToJson(deep, toJson)).toThrow();
    const ok = `${'<a>'.repeat(900)}x${'</a>'.repeat(900)}`;
    expect(xmlToJson(ok, toJson).elements).toBe(900);
  });
});

describe('isXmlName and toXmlName', () => {
  it('knows XML names', () => {
    expect(isXmlName('book')).toBe(true);
    expect(isXmlName('_x-1.2')).toBe(true);
    expect(isXmlName('ns:tag')).toBe(true);
    expect(isXmlName('名前')).toBe(true);
    for (const name of ['', '1st', 'first name', '-a', 'a/b', ':a', 'a:']) {
      expect(isXmlName(name), name).toBe(false);
    }
  });

  it('repairs anything into a name', () => {
    expect(toXmlName('first name')).toBe('first_name');
    expect(toXmlName('1st')).toBe('_1st');
    expect(toXmlName('')).toBe('_');
    expect(toXmlName('a/b?')).toBe('a_b_');
    expect(toXmlName('😀')).toBe('_');
    for (const name of ['first name', '1st', '', 'a/b?', '.x', '😀 smile']) {
      expect(isXmlName(toXmlName(name)), name).toBe(true);
    }
  });
});

describe('jsonToXml', () => {
  it('refuses two keys that would write the same attribute twice', () => {
    expect(() => xml({ r: { '@a': 1, '@attributes': { a: 2 } } })).toThrow(/“a”.*“r”/);
    expect(() => xml({ r: { '@a b': 1, '@a_b': 2 } })).toThrow(/“a_b”/);
    expect(xml({ r: { '@a': 1, '@attributes': { b: 2 } } })).toBe('<r a="1" b="2"/>\n');
  });

  it('uses the only key as the root and writes attributes, text and children', () => {
    expect(
      xml({ book: { '@id': 7, title: 'Dune', price: { '@currency': 'EUR', '#text': 9.5 } } }),
    ).toBe('<book id="7">\n  <title>Dune</title>\n  <price currency="EUR">9.5</price>\n</book>\n');
  });

  it('wraps other values in the root element', () => {
    expect(xml({ a: 1, b: 2 })).toBe('<root>\n  <a>1</a>\n  <b>2</b>\n</root>\n');
    expect(xml({ a: 1 }, { unwrap: false, root: 'data' })).toBe('<data>\n  <a>1</a>\n</data>\n');
    expect(xml([1, 2], { root: 'numbers' })).toBe(
      '<numbers>\n  <item>1</item>\n  <item>2</item>\n</numbers>\n',
    );
    expect(xml('hello')).toBe('<root>hello</root>\n');
    expect(xml({ list: [1, 2] })).toBe('<root>\n  <list>1</list>\n  <list>2</list>\n</root>\n');
  });

  it('repeats a key for each item of its list, and names items of nested lists', () => {
    expect(xml({ r: { tag: ['a', 'b'], grid: [[1, 2], []] } })).toBe(
      [
        '<r>',
        '  <tag>a</tag>',
        '  <tag>b</tag>',
        '  <grid>',
        '    <item>1</item>',
        '    <item>2</item>',
        '  </grid>',
        '  <grid/>',
        '</r>',
        '',
      ].join('\n'),
    );
  });

  it('writes null, empty strings and empty objects as empty elements, booleans as text', () => {
    expect(xml({ r: { a: null, b: '', c: {}, d: true, e: false, f: 0 } })).toBe(
      '<r>\n  <a/>\n  <b/>\n  <c/>\n  <d>true</d>\n  <e>false</e>\n  <f>0</f>\n</r>\n',
    );
  });

  it('escapes text and attribute values', () => {
    expect(xml({ r: { '@q': 'a "b" & <c>\n', '#text': 'x < y && z > w ]]>' } })).toBe(
      '<r q="a &quot;b&quot; &amp; &lt;c>&#10;">x &lt; y &amp;&amp; z &gt; w ]]&gt;</r>\n',
    );
  });

  it('takes attributes from an @attributes object', () => {
    expect(xml({ r: { '@attributes': { id: 'x', n: 2 }, v: 1 } })).toBe(
      '<r id="x" n="2">\n  <v>1</v>\n</r>\n',
    );
  });

  it('treats prefixed keys as elements when the prefix is empty', () => {
    expect(xml({ r: { '@id': 1 } }, { prefix: '' })).toBe('<r>\n  <_id>1</_id>\n</r>\n');
  });

  it('renames keys that are not XML names, and counts them', () => {
    const result = jsonToXml({ r: { 'first name': 'Ada', '1st': true, '': 0 } }, toXml);
    expect(result.xml).toBe(
      '<r>\n  <first_name>Ada</first_name>\n  <_1st>true</_1st>\n  <_>0</_>\n</r>\n',
    );
    expect(result.renamed).toBe(3);
  });

  it('replaces characters XML cannot hold, and counts them', () => {
    const result = jsonToXml({ r: 'a\u0000b\u0007c\uD800' }, toXml);
    expect(result.xml).toBe('<r>a�b�c�</r>\n');
    expect(result.replacedCharacters).toBe(3);
    expect(jsonToXml({ r: 'tab\tnew\nline 😀' }, toXml).replacedCharacters).toBe(0);
  });

  it('replaces lone surrogates and noncharacters without touching valid surrogate pairs', () => {
    const input = 'hi \uD800 mid \uDC00 rev \uDC00\uD800 adj \uD800😀\uDC00 end \uFFFE\uFFFF 🚀';
    const result = jsonToXml({ r: input }, toXml);
    expect(result.xml).toBe(
      '<r>hi \uFFFD mid \uFFFD rev \uFFFD\uFFFD adj \uFFFD😀\uFFFD end \uFFFD\uFFFD 🚀</r>\n',
    );
    expect(result.replacedCharacters).toBe(8);
  });

  it('indents with tabs, four spaces or not at all, with an optional declaration', () => {
    const value = { r: { a: 1 } };
    expect(xml(value, { indent: '\t' })).toBe('<r>\n\t<a>1</a>\n</r>\n');
    expect(xml(value, { indent: '    ' })).toBe('<r>\n    <a>1</a>\n</r>\n');
    expect(xml(value, { indent: '' })).toBe('<r><a>1</a></r>');
    expect(xml(value, { declaration: true })).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n<r>\n  <a>1</a>\n</r>\n',
    );
  });

  it('refuses a bad root name, attributes that hold objects, and runaway nesting', () => {
    expect(() => xml({ a: 1, b: 2 }, { root: '1 bad' })).toThrow(
      '“1 bad” cannot be the name of an XML element.',
    );
    expect(() => xml({ r: { '@a': { x: 1 } } })).toThrow(
      '“@a” would be an attribute, but it holds an object or a list. Attributes hold a single value.',
    );
    expect(() => xml({ r: { '@attributes': [1] } })).toThrow(
      '“@attributes” should hold an object of attribute names and values.',
    );
    let deep: unknown = 'x';
    for (let i = 0; i < 1100; i++) deep = { a: deep };
    expect(() => xml(deep)).toThrow(
      'The JSON is nested more than 1000 levels deep, too deep to write as XML.',
    );
  });

  it('writes a key called __proto__ as an element', () => {
    const value = JSON.parse('{"r":{"__proto__":"x"}}') as unknown;
    expect(xml(value)).toBe('<r>\n  <__proto__>x</__proto__>\n</r>\n');
  });
});

describe('round trip', () => {
  it('XML to JSON and back gives the same document', () => {
    const source = [
      '<catalog version="2">',
      '  <book id="1">',
      '    <title>Dune</title>',
      '    <tag>sf</tag>',
      '    <tag>classic</tag>',
      '    <price currency="EUR">9.50</price>',
      '  </book>',
      '  <book id="2">',
      '    <title>Les Misérables &amp; more</title>',
      '    <tag>novel</tag>',
      '    <empty/>',
      '  </book>',
      '</catalog>',
      '',
    ].join('\n');
    const value = xmlToJson(source, toJson).value;
    expect(xml(value)).toBe(source);
  });

  it('JSON to XML and back gives the same value', () => {
    const value = { order: { '@id': '42', item: ['tea', 'cake'], note: 'Ünïcödé 😀 <&>' } };
    const back = xmlToJson(xml(value), toJson).value;
    expect(JSON.parse(JSON.stringify(back))).toEqual(value);
  });
});
