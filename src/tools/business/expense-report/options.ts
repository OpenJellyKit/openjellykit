import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  employee: field.text(s.employee, '', { placeholder: s.employeePlaceholder }),
  team: field.text(s.team, ''),
  purpose: field.text(s.purpose, '', { placeholder: s.purposePlaceholder }),
  currency: field.select(
    s.currency,
    {
      USD: 'USD',
      EUR: 'EUR',
      GBP: 'GBP',
      INR: 'INR',
      CAD: 'CAD',
      AUD: 'AUD',
      NZD: 'NZD',
      SGD: 'SGD',
      ZAR: 'ZAR',
      CHF: 'CHF',
      SEK: 'SEK',
      NOK: 'NOK',
      DKK: 'DKK',
      MXN: 'MXN',
      BRL: 'BRL',
      AED: 'AED',
      CNY: 'CNY',
      JPY: 'JPY',
    },
    'EUR',
  ),
  pageSize: field.segmented(s.pageSize, { a4: s.a4, letter: s.letter }, 'a4'),
  notes: field.text(s.notes, '', { multiline: true }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
