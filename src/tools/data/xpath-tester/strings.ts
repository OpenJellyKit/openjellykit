import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/xpath-tester', {
  inputLabel: 'XML',
  inputPlaceholder: 'Paste XML here, or drop an .xml file',
  dropFile: 'Drop an XML file',
  resultTitle: 'Matches',
  emptyHint:
    'Paste XML or drop a file, then write an XPath expression above to see what it selects.',
  expression: 'XPath expression',
  expressionPlaceholder: '//book[price > 20]/title',
  defaultPrefix: 'Prefix for the default namespace',
  defaultPrefixHelp:
    'XPath 1.0 cannot match a default namespace without a prefix. Write elements in it as prefix:name.',

  emptyXml: 'Paste or drop an XML document to query.',
  emptyExpression: 'Write an XPath expression to evaluate.',
  notWellFormed: (line: number, column: number) =>
    `The XML is not well-formed: the first problem is on line ${line}, column ${column}.`,
  browserRefused: 'This browser could not read the XML document.',
  noXPath: 'This browser does not support XPath evaluation, so the expression cannot be run.',
  badPrefix: (prefix: string) =>
    `“${prefix}” cannot be a namespace prefix. Use letters, digits, hyphens, dots or underscores, starting with a letter.`,
  badExpression: 'That is not a valid XPath 1.0 expression.',
  unknownPrefix:
    'The expression uses a namespace prefix that the document does not declare. The prefixes it can use are listed under Namespaces.',

  noMatches: 'The expression matched nothing.',
  matched: (count: number) => `The expression matched ${pluralize(count, 'node')}.`,
  scalar: (type: string) => `The expression returned a ${type}.`,
  matchesTitle: 'Matched nodes',
  colIndex: '#',
  colKind: 'Type',
  colPath: 'Path',
  colValue: 'Text value',
  truncated: (shown: number, total: number) =>
    `The first ${formatNumber(shown, 0)} of ${formatNumber(total, 0)} matches are listed.`,
  markupTitle: 'Matched XML',
  markupFirst: (count: number) => `Matched XML (first ${count})`,
  resultType: 'Result type',
  resultValue: 'Value',
  typeNumber: 'number',
  typeString: 'string',
  typeBoolean: 'boolean',
  kindElement: 'Element',
  kindAttribute: 'Attribute',
  kindText: 'Text',
  kindCdata: 'CDATA',
  kindComment: 'Comment',
  kindInstruction: 'Processing instruction',
  kindDocument: 'Document',
  kindOther: 'Other',
  namespacesTitle: 'Namespaces',
  defaultNamespaceHint: (prefix: string) =>
    `The document has a default namespace. Unprefixed names in XPath 1.0 match only elements in no namespace, so write ${prefix}:name to match its elements.`,
  defaultNamespaceNoPrefix:
    'The document has a default namespace. Unprefixed names in XPath 1.0 match only elements in no namespace: set a prefix for the default namespace to reach its elements.',
  conflicts: (prefixes: string) =>
    `These prefixes are declared with more than one namespace in the document; the first declaration is used: ${prefixes}.`,

  sample: `<?xml version="1.0" encoding="UTF-8"?>
<order id="A-1042" placed="2026-03-14">
  <customer>
    <name>Sofia Brandt</name>
    <city>Malmö</city>
  </customer>
  <items>
    <item sku="TEA-07" qty="2" price="8.50">Sencha green tea</item>
    <item sku="MUG-11" qty="1" price="14.00">Stoneware mug</item>
    <item sku="HON-02" qty="3" price="6.25">Wildflower honey</item>
  </items>
  <!-- Gift wrap requested -->
  <note>Leave at the side door</note>
</order>`,
});
