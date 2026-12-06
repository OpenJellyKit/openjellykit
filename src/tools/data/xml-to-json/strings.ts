import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/xml-to-json', {
  attributes: 'Attributes',
  prefixed: 'Prefixed keys',
  grouped: 'Grouped',
  dropped: 'Left out',
  prefix: 'Attribute prefix',
  prefixHelp: 'Put before each attribute name. May be left empty.',
  textKey: 'Text key',
  textKeyHelp: 'Holds an element’s text when it also has attributes or children.',
  text: 'Text-only elements',
  asStrings: 'Plain values',
  asObjects: 'Objects',
  arrays: 'Lists',
  repeated: 'For repeats',
  always: 'Always',
  arraysHelp: 'Always makes every child element a list, so the shape does not depend on the data.',
  detectTypes: 'Detect numbers and booleans',
  trim: 'Trim whitespace',
  indent: 'Indent',
  twoSpaces: '2 spaces',
  fourSpaces: '4 spaces',
  minified: 'Minified',
  inputLabel: 'XML',
  inputPlaceholder: 'Paste or type XML, or open an .xml file.',
  outputLabel: 'JSON',
  emptyTextKey: 'The text key cannot be empty.',
  summary: (elements: number) => `Converted ${pluralize(elements, 'element')}.`,
  customEntities: (count: number) =>
    `${pluralize(count, 'reference')} to entities the DOCTYPE defines ${count === 1 ? 'was' : 'were'} kept as written, such as &name;.`,
  sample: `<?xml version="1.0" encoding="UTF-8"?>
<library city="Lyon">
  <book id="b1" available="true">
    <title>Le Petit Prince</title>
    <author>Antoine de Saint-Exupéry</author>
    <year>1943</year>
    <tag>fable</tag>
    <tag>classic</tag>
  </book>
  <book id="b2" available="false">
    <title>Les Misérables</title>
    <author>Victor Hugo</author>
    <year>1862</year>
    <price currency="EUR">12.90</price>
    <tag>novel</tag>
  </book>
</library>
`,
});
