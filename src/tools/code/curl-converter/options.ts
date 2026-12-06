import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  target: field.select(
    s.target,
    { fetch: s.fetch, axios: s.axios, python: s.python, go: s.go, php: s.php },
    'fetch',
  ),
} satisfies Fields;

export type CurlConverterOptions = FieldValues<typeof fields>;
