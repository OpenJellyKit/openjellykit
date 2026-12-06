// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { evaluateXPath, formatXPathNumber, inspect, MAX_ROWS, namespaceResolver } from './logic';
import { s } from './strings';

const run = (xml: string, expression: string, defaultPrefix = 'd') =>
  evaluateXPath(xml, { expression, defaultPrefix });

function nodes(xml: string, expression: string, defaultPrefix = 'd') {
  const { outcome } = run(xml, expression, defaultPrefix);
  if (outcome.type !== 'nodes') throw new Error(`expected nodes, got ${outcome.type}`);
  return outcome;
}

const ORDER = s.sample;

describe('node results', () => {
  it('selects attributes from the sample, in document order', () => {
    const result = nodes(ORDER, '//item[@qty > 1]/@sku');
    expect(result.count).toBe(2);
    expect(result.matches.map((m) => m.value)).toEqual(['TEA-07', 'HON-02']);
    expect(result.matches.map((m) => m.kind)).toEqual(['attribute', 'attribute']);
    expect(result.matches[0]?.path).toBe('/order[1]/items[1]/item[1]/@sku');
    expect(result.matches[1]?.markup).toBe('sku="HON-02"');
  });

  it('gives each element a path that selects it alone', () => {
    const result = nodes(ORDER, '//item');
    expect(result.matches.map((m) => m.path)).toEqual([
      '/order[1]/items[1]/item[1]',
      '/order[1]/items[1]/item[2]',
      '/order[1]/items[1]/item[3]',
    ]);
    for (const match of result.matches) {
      expect(nodes(ORDER, match.path).matches[0]?.value).toBe(match.value);
    }
    expect(result.matches[1]?.markup).toBe(
      '<item sku="MUG-11" qty="1" price="14.00">Stoneware mug</item>',
    );
  });

  it('handles text, comments and Unicode', () => {
    const city = nodes(ORDER, '//city/text()');
    expect(city.matches[0]).toMatchObject({
      kind: 'text',
      value: 'Malmö',
      path: '/order[1]/customer[1]/city[1]/text()[1]',
    });
    const comment = nodes(ORDER, '//comment()');
    expect(comment.matches[0]).toMatchObject({ kind: 'comment', value: 'Gift wrap requested' });
    const emoji = nodes('<r><名前 note="😀">東京</名前></r>', '//名前[@note="😀"]');
    expect(emoji.matches[0]).toMatchObject({ value: '東京', path: '/r[1]/名前[1]' });
  });

  it('returns an empty node-set', () => {
    expect(nodes(ORDER, '//missing').count).toBe(0);
    expect(inspect(ORDER, { expression: '//missing', defaultPrefix: 'd' }).summary).toEqual({
      tone: 'warn',
      text: 'The expression matched nothing.',
    });
  });

  it('lists at most MAX_ROWS rows but counts everything', () => {
    const xml = `<r>${'<i>x</i>'.repeat(MAX_ROWS + 100)}</r>`;
    const result = nodes(xml, '//i');
    expect(result.count).toBe(MAX_ROWS + 100);
    expect(result.matches).toHaveLength(MAX_ROWS);
    const readout = inspect(xml, { expression: '//i', defaultPrefix: '' });
    expect(
      readout.sections.some((x) => x.kind === 'note' && x.text.startsWith('The first 250 of 350')),
    ).toBe(true);
  });

  it('shortens long values', () => {
    const long = 'a'.repeat(1000);
    const value = nodes(`<r>${long}</r>`, '/r').matches[0]?.value ?? '';
    expect(Array.from(value)).toHaveLength(161);
    expect(value.endsWith('…')).toBe(true);
  });
});

describe('scalar results', () => {
  it('number', () => {
    expect(run(ORDER, 'count(//item)').outcome).toEqual({ type: 'number', value: 3 });
    expect(run(ORDER, 'sum(//item/@qty)').outcome).toEqual({ type: 'number', value: 6 });
  });
  it('string', () => {
    expect(run(ORDER, 'string(/order/@id)').outcome).toEqual({ type: 'string', value: 'A-1042' });
    expect(run(ORDER, 'concat(//name, " / ", //city)').outcome).toEqual({
      type: 'string',
      value: 'Sofia Brandt / Malmö',
    });
  });
  it('boolean', () => {
    expect(run(ORDER, 'count(//item) > 2').outcome).toEqual({ type: 'boolean', value: true });
    expect(
      inspect(ORDER, { expression: 'boolean(//missing)', defaultPrefix: 'd' }).summary?.text,
    ).toBe('The expression returned a boolean.');
  });
  it('formats XPath numbers', () => {
    expect(formatXPathNumber(Number.NaN)).toBe('NaN');
    expect(formatXPathNumber(Infinity)).toBe('Infinity');
    expect(formatXPathNumber(-Infinity)).toBe('-Infinity');
    expect(formatXPathNumber(2.5)).toBe('2.5');
  });
});

describe('namespaces', () => {
  const feed = `<feed xmlns="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
  <entry><title>One</title><media:thumbnail url="a.jpg"/></entry>
  <entry><title>Two</title></entry>
</feed>`;

  it('reaches default-namespace elements through the chosen prefix', () => {
    // Whether //entry also matches here is the engine's business: browsers follow XPath 1.0 and
    // match nothing (tool.e2e.ts checks that), while the test DOM is more lenient.
    // The test DOM's XPath does not resolve prefixes the way browsers do; tool.e2e.ts checks
    // //d:entry in every browser. Here: the paths name default-namespace elements by that prefix.
    const result = nodes(feed, '//*');
    expect(result.matches.map((m) => m.path)).toEqual([
      '/d:feed[1]',
      '/d:feed[1]/d:entry[1]',
      '/d:feed[1]/d:entry[1]/d:title[1]',
      '/d:feed[1]/d:entry[1]/media:thumbnail[1]',
      '/d:feed[1]/d:entry[2]',
      '/d:feed[1]/d:entry[2]/d:title[1]',
    ]);
    expect(nodes(feed, '/*', 'atom').matches[0]?.path).toBe('/atom:feed[1]');
    expect(nodes(feed, '/*', '').matches[0]?.path).toBe('/feed[1]');
  });

  it('uses prefixes the document declares', () => {
    expect(nodes(feed, '//media:thumbnail/@url').matches[0]?.value).toBe('a.jpg');
  });

  it('explains an empty result in a default namespace', () => {
    const readout = inspect(feed, { expression: '//summary', defaultPrefix: 'd' });
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.defaultNamespaceHint('d'),
    });
    const listed = readout.sections.find((x) => x.kind === 'rows' && x.title === 'Namespaces');
    expect(listed?.kind === 'rows' && listed.rows.map((r) => r.label)).toEqual(['media', 'd']);
  });

  it('gives a usable path to elements in a nested default namespace', () => {
    const xml =
      '<html xmlns="urn:x"><body><svg xmlns="urn:svg"><rect/></svg><a:b xmlns:a="urn:a"/></body></html>';
    // An unprefixed svg[1] would match only an svg element in no namespace.
    expect(nodes(xml, '//*').matches.map((m) => m.path)).toEqual([
      '/d:html[1]',
      '/d:html[1]/d:body[1]',
      "/d:html[1]/d:body[1]/*[local-name()='svg' and namespace-uri()='urn:svg'][1]",
      "/d:html[1]/d:body[1]/*[local-name()='svg' and namespace-uri()='urn:svg'][1]/*[local-name()='rect' and namespace-uri()='urn:svg'][1]",
      '/d:html[1]/d:body[1]/a:b[1]',
    ]);
    // A prefix the document declares elsewhere for that namespace is used instead.
    const declared = '<r xmlns="urn:r" xmlns:s="urn:svg"><svg xmlns="urn:svg"/></r>';
    expect(nodes(declared, '/*/*').matches[0]?.path).toBe('/d:r[1]/s:svg[1]');
  });

  it('binds the xml prefix, which documents never declare', () => {
    // Browsers ask the resolver for every prefix, xml included (tool.e2e.ts runs //@xml:lang).
    const resolve = namespaceResolver(new Map([['a', 'urn:a']]));
    expect(resolve('xml')).toBe('http://www.w3.org/XML/1998/namespace');
    expect(resolve('a')).toBe('urn:a');
    expect(resolve('b')).toBeNull();
    expect(resolve(null)).toBeNull();
  });

  it('reports a prefix declared twice', () => {
    const xml = '<r><a:x xmlns:a="urn:1"/><a:y xmlns:a="urn:2"/></r>';
    expect(run(xml, '//a:x').conflicts).toEqual(['a']);
  });

  it('refuses a malformed prefix', () => {
    expect(() => run(feed, '//d:entry', '1bad')).toThrow('“1bad” cannot be a namespace prefix');
  });
});

describe('errors', () => {
  it('rejects empty input', () => {
    expect(() => run('', '//a')).toThrow(s.emptyXml);
    expect(() => run('   \n', '//a')).toThrow(s.emptyXml);
    expect(() => run(ORDER, '   ')).toThrow(s.emptyExpression);
  });

  it('points at malformed XML', () => {
    expect(() => run('<a>\n  <b></a>', '//a')).toThrow(
      'The XML is not well-formed: the first problem is on line 2, column 6.',
    );
  });

  it('rejects a broken expression', () => {
    expect(() => run(ORDER, '//item[')).toThrow(s.badExpression);
    expect(() => run(ORDER, '!!')).toThrow(s.badExpression);
    expect(() => run(ORDER, 'matches(//name, "S.*")')).toThrow(s.badExpression);
  });

  it('is not fooled by hostile names', () => {
    const result = nodes(
      '<r><__proto__ constructor="x">1</__proto__></r>',
      '//__proto__/@constructor',
    );
    expect(result.matches[0]?.value).toBe('x');
  });

  it('does not expand external entities', () => {
    const xml = '<!DOCTYPE r [<!ENTITY ext SYSTEM "file:///etc/passwd">]><r>&ext;</r>';
    let value = '';
    try {
      const result = nodes(xml, '/r');
      value = result.matches[0]?.value ?? '';
    } catch {
      value = '';
    }
    expect(value).not.toContain('root:');
  });
});
