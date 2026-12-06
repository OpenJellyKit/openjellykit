import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

export const fields = {
  method: field.select(
    s.method,
    {
      GET: 'GET',
      POST: 'POST',
      PUT: 'PUT',
      PATCH: 'PATCH',
      DELETE: 'DELETE',
      HEAD: 'HEAD',
      OPTIONS: 'OPTIONS',
    },
    'POST',
  ),
  url: field.text(s.url, 'https://api.example.com/v1/customers', {
    mono: true,
    inputMode: 'url',
    placeholder: s.urlPlaceholder,
    maxLength: 8192,
  }),
  headers: field.text(s.headers, code`Authorization: Bearer YOUR_TOKEN`, {
    multiline: true,
    mono: true,
    maxLength: 20_000,
    help: s.headersHelp,
  }),
  bodyKind: field.segmented(
    s.bodyKind,
    { none: s.none, json: s.json, form: s.form, text: s.text },
    'json',
  ),
  body: field.text(
    s.body,
    '{\n  "name": "Ada Lovelace",\n  "email": "ada@example.com",\n  "plan": "team",\n  "seats": 5\n}',
    {
      multiline: true,
      mono: true,
      maxLength: 200_000,
      help: s.bodyHelp,
      when: (values) => values.bodyKind !== 'none',
    },
  ),
  call: field.segmented(s.call, { shorthand: s.shorthand, config: s.config }, 'shorthand'),
  style: field.segmented(s.style, { async: s.asyncAwait, then: s.promises }, 'async'),
  loading: field.segmented(s.loading, { import: s.esImport, global: s.scriptTag }, 'import'),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
