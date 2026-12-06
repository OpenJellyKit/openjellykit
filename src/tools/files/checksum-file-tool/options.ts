import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.mode, { create: s.modeCreate, verify: s.modeVerify }, 'create'),
  algorithm: field.select(
    s.algorithm,
    { sha256: 'SHA-256', sha512: 'SHA-512', sha384: 'SHA-384', sha1: 'SHA-1', md5: 'MD5' },
    'sha256',
    { when: (values) => values.mode === 'create' },
  ),
  style: field.segmented(s.style, { gnu: s.styleGnu, bsd: s.styleBsd }, 'gnu', {
    help: s.styleHelp,
    when: (values) => values.mode === 'create',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
