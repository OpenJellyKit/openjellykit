import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

const METHODS = {
  GET: 'GET',
  POST: 'POST',
  PUT: 'PUT',
  PATCH: 'PATCH',
  DELETE: 'DELETE',
  HEAD: 'HEAD',
  OPTIONS: 'OPTIONS',
};

const hasBody = (values: Readonly<Record<string, unknown>>) =>
  values.method !== 'GET' && values.method !== 'HEAD';

export const fields = {
  method: field.select(s.method, METHODS, 'GET'),
  url: field.text(s.url, 'https://api.example.com/v1/items?limit=10', {
    mono: true,
    inputMode: 'url',
    placeholder: s.urlPlaceholder,
    maxLength: 8192,
  }),
  headers: field.text(s.headers, code`Accept: application/json`, {
    multiline: true,
    mono: true,
    placeholder: s.headersPlaceholder,
    maxLength: 20_000,
    help: s.headersHelp,
  }),
  bodyType: field.segmented(
    s.bodyType,
    { none: s.none, json: s.json, form: s.form, text: s.text },
    'none',
    {
      when: hasBody,
    },
  ),
  body: field.text(s.body, '', {
    multiline: true,
    mono: true,
    maxLength: 200_000,
    help: s.bodyHelp,
    when: (values) => hasBody(values) && values.bodyType !== 'none',
  }),
  auth: field.segmented(s.auth, { none: s.none, basic: s.basic, bearer: s.bearer }, 'none'),
  user: field.text(s.user, '', { maxLength: 1000, when: (values) => values.auth === 'basic' }),
  password: field.text(s.password, '', {
    maxLength: 1000,
    when: (values) => values.auth === 'basic',
  }),
  token: field.text(s.token, '', {
    mono: true,
    maxLength: 10_000,
    when: (values) => values.auth === 'bearer',
  }),
  followRedirects: field.toggle(s.followRedirects, false),
  compressed: field.toggle(s.compressed, false),
  insecure: field.toggle(s.insecure, false, { help: s.insecureHelp }),
  timeout: field.number(s.timeout, 0, {
    min: 0,
    max: 3600,
    step: 1,
    unit: s.seconds,
    help: s.timeoutHelp,
  }),
} satisfies Fields;

export type CurlGeneratorOptions = FieldValues<typeof fields>;
