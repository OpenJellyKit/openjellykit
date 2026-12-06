import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  amount: field.text(s.amount, '1,250.75', {
    placeholder: s.amountPlaceholder,
    inputMode: 'decimal',
  }),
  currency: field.select(
    s.currency,
    {
      USD: s.usd,
      EUR: s.eur,
      GBP: s.gbp,
      INR: s.inr,
      CAD: s.cad,
      AUD: s.aud,
      NZD: s.nzd,
      SGD: s.sgd,
      ZAR: s.zar,
      CHF: s.chf,
      AED: s.aed,
      JPY: s.jpy,
      CNY: s.cny,
    },
    'USD',
  ),
  numbering: field.segmented(s.numbering, { western: s.western, indian: s.indian }, 'western', {
    help: s.numberingHelp,
  }),
  style: field.segmented(s.style, { words: s.wordsStyle, fraction: s.fractionStyle }, 'words'),
  letterCase: field.select(
    s.letterCase,
    { sentence: s.sentenceCase, title: s.titleCase, upper: s.upperCase, lower: s.lowerCase },
    'sentence',
  ),
  only: field.toggle(s.only, false, { help: s.onlyHelp }),
  and: field.toggle(s.and, false, { help: s.andHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
