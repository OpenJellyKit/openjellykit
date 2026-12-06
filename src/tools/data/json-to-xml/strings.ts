import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/json-to-xml', {
  root: 'Root element',
  unwrap: 'Use the only key as the root',
  unwrapHelp: 'When the JSON is an object with one key, that key becomes the root element.',
  prefix: 'Attribute prefix',
  prefixHelp: 'Keys starting with this become attributes. Leave empty for none.',
  textKey: 'Text key',
  textKeyHelp: 'A key whose value becomes the element’s own text.',
  itemName: 'List item element',
  itemNameHelp: 'Names the items of a list inside a list, or of a list at the top.',
  indent: 'Indent',
  twoSpaces: '2 spaces',
  fourSpaces: '4 spaces',
  tab: 'Tab',
  none: 'None',
  declaration: 'XML declaration',
  inputLabel: 'JSON',
  inputPlaceholder: 'Paste or type JSON, or open a .json file.',
  outputLabel: 'XML',
  invalidJson: 'That is not valid JSON.',
  position: (line: number, column: number) => `Line ${line}, column ${column}.`,
  badItemName: (name: string) => `“${name}” cannot be the name of an XML element.`,
  emptyTextKey: 'The text key cannot be empty.',
  summary: (elements: number) => `Wrote ${pluralize(elements, 'element')}.`,
  renamed: (count: number) =>
    `${pluralize(count, 'key was', 'keys were')} not a valid XML name and ${count === 1 ? 'was' : 'were'} changed, such as “first name” to first_name.`,
  replaced: (count: number) =>
    `${pluralize(count, 'character')} that XML cannot hold ${count === 1 ? 'was' : 'were'} replaced with �.`,
  unsafeNumbers: (count: number) =>
    `${pluralize(count, 'number has', 'numbers have')} more digits than JavaScript keeps exactly, so ${count === 1 ? 'its' : 'their'} last digits may differ. Quote long numbers in the JSON to keep them exact.`,
  sample: `{
  "order": {
    "@id": "A-1042",
    "@status": "shipped",
    "customer": {
      "name": "Zoë Martin",
      "email": "zoe@example.com"
    },
    "item": [
      { "@sku": "TEA-01", "name": "Sencha green tea", "quantity": 2, "price": 7.5 },
      { "@sku": "CUP-03", "name": "Stoneware cup", "quantity": 1, "price": 14 }
    ],
    "note": "Leave at the door & ring twice",
    "gift": false
  }
}
`,
});
