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
  url: field.text(s.url, 'https://api.example.com/v1/tickets?notify=true', {
    mono: true,
    inputMode: 'url',
    placeholder: s.urlPlaceholder,
    maxLength: 8192,
  }),
  headers: field.text(s.headers, code`Authorization: Bearer YOUR_TOKEN\nX-Request-Id: 7f3a9c`, {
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
    '{\n  "title": "Printer on floor 3 is offline",\n  "priority": 2,\n  "tags": ["hardware", "office"]\n}',
    {
      multiline: true,
      mono: true,
      maxLength: 200_000,
      help: s.bodyHelp,
      when: (values) => values.bodyKind !== 'none',
    },
  ),
  multiline: field.toggle(s.multiline, true),
  verbose: field.toggle(s.verbose),
  follow: field.toggle(s.follow),
  offline: field.toggle(s.offline),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
