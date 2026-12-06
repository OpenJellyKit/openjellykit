import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  secret: field.text(s.secret, '', {
    mono: true,
    placeholder: s.secretPlaceholder,
    help: s.secretHelp,
    maxLength: 4096,
  }),
  issuer: field.text(s.issuer, '', { placeholder: s.issuerPlaceholder, maxLength: 100 }),
  account: field.text(s.account, '', { placeholder: s.accountPlaceholder, maxLength: 100 }),
  algorithm: field.segmented(
    s.algorithm,
    { SHA1: 'SHA1', SHA256: 'SHA256', SHA512: 'SHA512' },
    'SHA1',
  ),
  digits: field.segmented(s.digits, { '6': '6', '7': '7', '8': '8' }, '6'),
  period: field.number(s.period, 30, { min: 1, max: 300, step: 1, unit: s.seconds }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
