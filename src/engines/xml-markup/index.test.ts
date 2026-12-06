import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  MAX_DEPTH,
  describeXmlPosition,
  describeXmlProblem,
  formatXml,
  parseXml,
  positionOf,
  type XmlLayout,
  type XmlProblem,
} from './index';

function problem(text: string): XmlProblem {
  const result = parseXml(text);
  if (result.ok) throw new Error(`expected a problem in ${text}`);
  return result.problem;
}

const pretty: XmlLayout = { mode: 'pretty', indent: '  ', keepComments: true };
const minify: XmlLayout = { mode: 'minify', indent: '', keepComments: true };

describe('parseXml: well-formed documents', () => {
  it('accepts a full document and counts what it holds', () => {
    const text = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE note [<!ENTITY who "Ana">]>
<!-- a note -->
<note xmlns="urn:x" xmlns:h="urn:h" id='7'>
  <to>&who;</to>
  <h:body><![CDATA[1 < 2 & 3]]> &amp; &#169; &#x1F600;</h:body>
  <?render fast?>
  <empty/>
</note>
`;
    const result = parseXml(text);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.stats).toMatchObject({
      root: 'note',
      elements: 4,
      attributes: 3,
      maxDepth: 2,
      distinctNames: 4,
      comments: 1,
      cdata: 1,
      processingInstructions: 1,
      namespaces: 2,
      doctype: true,
      version: '1.0',
      encoding: 'UTF-8',
      entitiesUnchecked: false,
    });
  });

  it('accepts Unicode names and text', () => {
    const result = parseXml('<café naïve="日本">ü 🎉 Ελληνικά</café>');
    expect(result.ok).toBe(true);
  });

  it('accepts a byte order mark and a > inside an attribute value', () => {
    expect(parseXml('﻿<a b="x > y"/>').ok).toBe(true);
  });

  it('leaves unknown entities alone when an external DTD may define them', () => {
    const result = parseXml(
      '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0//EN" "x.dtd"><html>&nbsp;</html>',
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.stats.entitiesUnchecked).toBe(true);
  });

  it('handles very large and deeply nested input', () => {
    const big = `<list>${'<item a="1">text &amp; more</item>'.repeat(50_000)}</list>`;
    const result = parseXml(big);
    expect(result.ok && result.stats.elements).toBe(50_001);
    const deep = `${'<a>'.repeat(MAX_DEPTH)}${'</a>'.repeat(MAX_DEPTH)}`;
    expect(parseXml(deep).ok).toBe(true);
    const tooDeep = `${'<a>'.repeat(MAX_DEPTH + 1)}${'</a>'.repeat(MAX_DEPTH + 1)}`;
    expect(problem(tooDeep).code).toBe('tooDeep');
  });
});

describe('parseXml: problems and where they are', () => {
  const cases: [string, string, number, number][] = [
    ['', 'empty', 1, 1],
    ['  \n ', 'empty', 1, 1],
    ['<!-- only -->', 'noRoot', 1, 14],
    ['<a/>\n<b/>', 'multipleRoots', 2, 1],
    ['hello <a/>', 'textOutsideRoot', 1, 1],
    ['<a/>\n tail', 'textOutsideRoot', 2, 2],
    ['<a>\n<b>', 'unclosedTag', 2, 1],
    ['<a><b>x</a>', 'mismatchedTag', 1, 8],
    ['<a/></a>', 'unexpectedEndTag', 1, 5],
    ['<a></a x>', 'badEndTag', 1, 8],
    ['<1a/>', 'badName', 1, 1],
    ['<a>< b</a>', 'strayLessThan', 1, 4],
    ['<a><!ELEMENT x></a>', 'badMarkup', 1, 4],
    ['<a b="1"c="2"/>', 'missingSpace', 1, 9],
    ['<a b/>', 'attributeWithoutValue', 1, 5],
    ['<a b=1/>', 'unquotedAttribute', 1, 6],
    ['<a b="1" b="2"/>', 'duplicateAttribute', 1, 9],
    ['<a b="<"/>', 'ltInAttribute', 1, 7],
    ['<a>fish & chips</a>', 'badEntity', 1, 9],
    ['<a>&nbsp;</a>', 'undefinedEntity', 1, 4],
    ['<a>&#0;</a>', 'badCharRef', 1, 4],
    ['<a>\u0001</a>', 'illegalChar', 1, 4],
    ['<a><!-- x</a>', 'unclosedComment', 1, 4],
    ['<a><!-- a -- b --></a>', 'doubleHyphen', 1, 11],
    ['<a><![CDATA[x</a>', 'unclosedCdata', 1, 4],
    ['<![CDATA[x]]><a/>', 'cdataOutsideRoot', 1, 1],
    ['<a>x ]]> y</a>', 'cdataEndInText', 1, 6],
    ['<a><?pi x</a>', 'unclosedPi', 1, 4],
    ['<a/><?xml version="1.0"?>', 'misplacedDeclaration', 1, 5],
    ['<?xml encoding="UTF-8"?><a/>', 'badDeclaration', 1, 1],
    ['<!DOCTYPE a [<!ENTITY x "y">', 'unclosedDoctype', 1, 1],
    ['<a/><!DOCTYPE a>', 'misplacedDoctype', 1, 5],
    ['<a b="1"', 'unfinishedTag', 1, 1],
  ];
  it.each(cases)('%j is %s at %i:%i', (text, code, line, column) => {
    const found = problem(text);
    expect(found.code).toBe(code);
    expect([found.line, found.column]).toEqual([line, column]);
  });

  it('counts columns in characters, so emoji before an error do not shift it', () => {
    expect(problem('<a>🎉🎉 & </a>').column).toBe(7);
    expect(positionOf('ab\ncd', 4)).toEqual({ line: 2, column: 2 });
  });

  it('reports a lone surrogate as an illegal character', () => {
    expect(problem('<a>\uD800</a>')).toMatchObject({ code: 'illegalChar', name: 'U+D800' });
  });

  it('describes every problem in words', () => {
    expect(describeXmlProblem(problem('<a><b>x</a>'))).toBe(
      'Found </a> where </b> was expected (it was opened on line 1).',
    );
    expect(describeXmlProblem(problem('<a>\n<b>'))).toBe(
      'The element <b> opened on line 2 is never closed.',
    );
    expect(describeXmlProblem(problem('<a>&nbsp;</a>'))).toBe(
      'The entity &nbsp; is not defined. XML predefines only &amp; &lt; &gt; &quot; and &apos;.',
    );
    expect(describeXmlProblem(problem('<a>\u0001</a>'))).toBe(
      'The character U+0001 is not allowed in XML.',
    );
    expect(describeXmlPosition(problem('<a>\n <b></a>'))).toBe('Line 2, column 5');
  });

  it('does not treat __proto__ specially', () => {
    expect(parseXml('<__proto__ constructor="1" __proto__="2"/>').ok).toBe(true);
    expect(problem('<a __proto__="1" __proto__="2"/>').code).toBe('duplicateAttribute');
  });
});

describe('formatXml', () => {
  it('indents element-only content and keeps everything else as written', () => {
    const text =
      '<?xml version="1.0"?><!-- c --><root  a="1"   b=\'2\'><item>One</item><item><sub/></item><empty></empty></root>';
    expect(formatXml(text, pretty).output).toBe(
      `<?xml version="1.0"?>
<!-- c -->
<root a="1" b='2'>
  <item>One</item>
  <item>
    <sub/>
  </item>
  <empty></empty>
</root>
`,
    );
  });

  it('uses the indent it is given', () => {
    expect(formatXml('<a><b/></a>', { ...pretty, indent: '\t' }).output).toBe(
      '<a>\n\t<b/>\n</a>\n',
    );
    expect(formatXml('<a><b/></a>', { ...pretty, indent: '    ' }).output).toBe(
      '<a>\n    <b/>\n</a>\n',
    );
  });

  it('never changes mixed content or text', () => {
    const text = '<p>Hello <b>bold</b>  and <i> spaced </i>!</p>';
    expect(formatXml(text, pretty).output).toBe(`${text}\n`);
    expect(formatXml('<a><t>  padded  </t></a>', pretty).output).toBe(
      '<a>\n  <t>  padded  </t>\n</a>\n',
    );
  });

  it('keeps xml:space="preserve" subtrees exactly', () => {
    const text = '<a><pre xml:space="preserve">\n  <x/>\n</pre></a>';
    expect(formatXml(text, pretty).output).toBe(
      '<a>\n  <pre xml:space="preserve">\n  <x/>\n</pre>\n</a>\n',
    );
  });

  it('minifies by dropping whitespace between tags only', () => {
    const text = '<?xml version="1.0"?>\n<root>\n  <a> x </a>\n  <b>\n    <c/>\n  </b>\n</root>\n';
    expect(formatXml(text, minify).output).toBe(
      '<?xml version="1.0"?><root><a> x </a><b><c/></b></root>',
    );
  });

  it('removes comments when asked, even inside mixed content', () => {
    const text = '<a><!-- x --><b>t<!-- y -->u</b></a>';
    expect(formatXml(text, { ...minify, keepComments: false }).output).toBe('<a><b>tu</b></a>');
  });

  it('round-trips: formatted output is well-formed and minifies back to the same thing', () => {
    const text = '<r><a k="&amp;">1 &lt; 2</a><b><![CDATA[<raw>]]></b><c><d><e/></d></c></r>';
    const formatted = formatXml(text, pretty).output;
    expect(parseXml(formatted).ok).toBe(true);
    expect(formatXml(formatted, minify).output).toBe(text);
  });

  it('keeps Unicode intact', () => {
    expect(formatXml('<a><b>日本語 🎉</b></a>', minify).output).toBe('<a><b>日本語 🎉</b></a>');
  });

  it('throws the problem as a ToolError with its position', () => {
    expect(() => formatXml('<a><b></a>', pretty)).toThrow(ToolError);
    try {
      formatXml('<a>\n<b></a>', pretty);
    } catch (error) {
      expect((error as ToolError).message).toBe(
        'Found </a> where </b> was expected (it was opened on line 2).',
      );
      expect((error as ToolError).detail).toBe('Line 2, column 4');
    }
  });

  it('formats a large document', () => {
    const big = `<list>${'<item><v>1</v></item>'.repeat(20_000)}</list>`;
    const output = formatXml(big, pretty).output;
    expect(output.split('\n')).toHaveLength(20_000 * 3 + 3);
  });
});
