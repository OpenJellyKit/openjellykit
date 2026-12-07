import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

export const fields = {
  // What the request is written as. The Axios and HTTPie routes are this page opened on theirs.
  target: field.segmented(
    s.target,
    { fetch: s.targetFetch, axios: s.targetAxios, httpie: s.targetHttpie },
    'fetch',
  ),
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

  // JavaScript: fetch() and Axios.
  call: field.segmented(s.call, { shorthand: s.shorthand, config: s.config }, 'shorthand', {
    when: (values) => values.target === 'axios',
  }),
  style: field.segmented(s.style, { async: s.asyncAwait, then: s.promises }, 'async', {
    when: (values) => values.target !== 'httpie',
  }),
  response: field.select(
    s.responseAs,
    { json: s.responseJson, text: s.responseText, none: s.responseNone },
    'json',
    { when: (values) => values.target === 'fetch' },
  ),
  checkStatus: field.toggle(s.checkStatus, true, {
    help: s.checkStatusHelp,
    when: (values) => values.target === 'fetch',
  }),
  loading: field.segmented(s.loading, { import: s.esImport, global: s.scriptTag }, 'import', {
    when: (values) => values.target === 'axios',
  }),

  // The HTTPie command line.
  multiline: field.toggle(s.multiline, true, { when: (values) => values.target === 'httpie' }),
  verbose: field.toggle(s.verbose, false, { when: (values) => values.target === 'httpie' }),
  follow: field.toggle(s.follow, false, { when: (values) => values.target === 'httpie' }),
  offline: field.toggle(s.offline, false, { when: (values) => values.target === 'httpie' }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
