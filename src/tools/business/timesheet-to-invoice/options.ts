import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  from: field.text(s.from, s.fromSample, { multiline: true }),
  billTo: field.text(s.billTo, s.billToSample, { multiline: true }),
  invoiceNumber: field.text(s.invoiceNumber, s.invoiceNumberSample),
  issueDate: field.text(s.issueDate, '', { placeholder: s.issueDateHint }),
  dueDays: field.number(s.dueDays, 30, { min: 0, max: 365, step: 1, unit: s.days }),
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
    'GBP',
  ),
  rate: field.text(s.rate, '85.00', { inputMode: 'decimal', help: s.rateHint }),
  grouping: field.segmented(
    s.grouping,
    { day: s.perDay, task: s.perTask, entry: s.perEntry },
    'day',
  ),
  rounding: field.select(
    s.rounding,
    { '1': s.noRounding, '6': s.sixMinutes, '15': s.quarterHour, '30': s.halfHour },
    '1',
  ),
  dateOrder: field.select(s.dateOrder, { ymd: s.ymd, dmy: s.dmy, mdy: s.mdy }, 'ymd'),
  taxRate: field.text(s.taxRate, '20', { inputMode: 'decimal', help: s.taxRateHint }),
  taxLabel: field.text(s.taxLabel, s.taxLabelSample),
  pageSize: field.segmented(s.pageSize, { a4: s.a4, letter: s.letter }, 'a4'),
  notes: field.text(s.notes, s.notesSample, { multiline: true }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
