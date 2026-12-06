import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/json-schema-generator', {
  samples: 'Top-level array is a list of examples',
  samplesHelp: 'Describe one item instead of the array, merging every item into it.',
  required: 'Mark keys found in every object as required',
  noExtra: 'Disallow keys not seen (additionalProperties: false)',
  formats: 'Detect string formats',
  formatsHelp: 'date-time, date, time, email, uri, uuid and ipv4, when every value matches.',
  inputLabel: 'Sample JSON',
  inputPlaceholder: 'Paste one or more sample JSON values here, or drop a .json file',
  outputLabel: 'JSON Schema',
  invalidJson: 'That is not valid JSON.',
  tooDeep: (limit: number) => `The JSON is nested more than ${limit} levels deep.`,
  notAnArray: 'Examples mode needs a top-level array of sample values.',
  emptyArray: 'The array is empty, so there is nothing to learn from.',
  inferred: (properties: number, objects: number) =>
    `${pluralize(properties, 'property', 'properties')} described, from ${pluralize(objects, 'object')} in the sample.`,
  fromExamples: (examples: number) => `Merged from ${pluralize(examples, 'example')}.`,
  sample: `[
  {
    "id": "6f1c2a4e-3b7d-4c8e-9f10-2a3b4c5d6e7f",
    "name": "Amara Lindqvist",
    "email": "amara@example.org",
    "age": 34,
    "verified": true,
    "joined": "2024-03-18T09:12:00Z",
    "tags": ["editor", "beta"],
    "address": { "city": "Gothenburg", "postcode": "411 06" }
  },
  {
    "id": "0b9e8d7c-6a5f-4e3d-8c2b-1a0f9e8d7c6b",
    "name": "Rui Tavares",
    "email": "rui@example.net",
    "age": 41.5,
    "verified": false,
    "joined": "2025-11-02T17:40:31Z",
    "tags": [],
    "address": { "city": "Porto", "postcode": null },
    "nickname": "Ruizinho"
  }
]`,
});
