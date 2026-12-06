import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/json-to-typescript', {
  declaration: 'Declare as',
  interface: 'interface',
  typeAlias: 'type',
  rootName: 'Root type name',
  rootNameHelp: 'Letters, digits and underscores. Nested types are named after their keys.',
  exportTypes: 'Export',
  readonly: 'Read-only properties',
  inputLabel: 'JSON',
  inputPlaceholder: 'Paste a JSON sample here, or drop a .json file',
  outputLabel: 'TypeScript',
  invalidJson: 'That is not valid JSON.',
  tooDeep: 'This JSON is nested too deeply to turn into types.',
  tooDeepDetail: (limit: number) => `This tool follows up to ${limit} levels of nesting.`,
  badRootName: (name: string) => `“${name}” cannot be used as a type name.`,
  badRootNameDetail:
    'Start with a letter or underscore, and use only letters, digits and underscores.',
  summary: (count: number) => `Generated ${pluralize(count, 'type')}.`,
  sample: `{
  "id": 4821,
  "status": "shipped",
  "placedAt": "2026-03-14T09:26:53Z",
  "customer": { "id": 77, "name": "Ana Silva", "email": "ana@example.com", "vip": false },
  "items": [
    { "sku": "KB-104", "title": "Mechanical keyboard", "qty": 1, "price": 89.5 },
    { "sku": "CBL-USBC", "title": "USB-C cable", "qty": 2, "price": 12, "discount": 0.1 }
  ],
  "shipping": { "method": "standard", "trackingNumber": null, "address": { "city": "Lisbon", "country": "PT" } },
  "tags": ["gift", "priority"],
  "notes": null
}`,
});
