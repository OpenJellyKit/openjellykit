import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/xml-validator', {
  inputLabel: 'XML',
  inputPlaceholder: 'Paste XML here, or drop an .xml file',
  dropFile: 'Drop an XML file',
  resultTitle: 'Check',
  emptyHint: 'Paste XML or drop a file to check that it is well-formed.',
  wellFormed: (root: string) => `Well-formed XML. The root element is <${root}>.`,
  notWellFormed: (line: number, column: number) =>
    `Not well-formed: the first problem is on line ${line}, column ${column}.`,
  problem: 'Problem',
  line: 'Line',
  column: 'Column',
  where: 'Where',
  elements: 'Elements',
  attributes: 'Attributes',
  depth: 'Deepest nesting',
  names: 'Distinct element names',
  document: 'Document',
  root: 'Root element',
  version: 'XML version',
  encoding: 'Declared encoding',
  notDeclared: 'Not declared',
  doctype: 'DOCTYPE',
  present: 'Present',
  absent: 'None',
  namespaces: 'Namespace declarations',
  comments: 'Comments',
  cdata: 'CDATA sections',
  instructions: 'Processing instructions',
  levels: (count: number) => pluralize(count, 'level'),
  scope:
    'Well-formedness only: the document was not checked against a DTD or XSD schema, so element and attribute names are not validated.',
  entitiesUnchecked:
    'The DOCTYPE refers to an external DTD or parameter entities, so entity references not defined in the document itself were accepted without checking.',
  sample: `<?xml version="1.0" encoding="UTF-8"?>
<order id="A-1042" xmlns="urn:example:orders">
  <customer>
    <name>Sofia Brandt</name>
    <email>sofia@example.com</email>
  </customer>
  <items>
    <item sku="TEA-07" qty="2">Sencha green tea</item>
    <item sku="MUG-11" qty="1">Stoneware mug &amp; lid</item>
  </items>
  <note>Leave at the side door</notes>
</order>`,
});
