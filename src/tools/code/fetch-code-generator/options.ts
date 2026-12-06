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
  url: field.text(s.url, 'https://api.example.com/v1/orders', {
    mono: true,
    inputMode: 'url',
    placeholder: s.urlPlaceholder,
    maxLength: 8192,
  }),
  headers: field.text(s.headers, code`Authorization: Bearer YOUR_TOKEN\nAccept: application/json`, {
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
  body: field.text(s.body, '{\n  "item": "notebook",\n  "quantity": 2,\n  "gift": false\n}', {
    multiline: true,
    mono: true,
    maxLength: 200_000,
    help: s.bodyHelp,
    when: (values) => values.bodyKind !== 'none',
  }),
  style: field.segmented(s.style, { async: s.asyncAwait, then: s.promises }, 'async'),
  response: field.select(
    s.responseAs,
    { json: s.responseJson, text: s.responseText, none: s.responseNone },
    'json',
  ),
  checkStatus: field.toggle(s.checkStatus, true, { help: s.checkStatusHelp }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
