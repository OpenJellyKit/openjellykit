import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('business/currency-formatter', {
  locale: 'Locale',
  localePlaceholder: 'en-US',
  localeHelp: 'A language and region tag such as en-US, en-GB, de-DE, fr-CH, hi-IN or ja-JP.',
  currency: 'Currency code',
  currencyHelp: 'The three-letter ISO 4217 code: USD, EUR, GBP, JPY, INR…',
  display: 'Show the currency as',
  symbol: 'Symbol',
  narrowSymbol: 'Narrow symbol',
  code: 'Code',
  name: 'Name',
  negatives: 'Negative amounts',
  minusSign: 'Minus sign',
  accounting: 'Accounting',
  negativesHelp: 'Accounting style shows losses in parentheses where the locale does so.',
  decimals: 'Decimal places',
  decimalsAuto: 'Currency default',
  grouping: 'Group thousands',
  plainSpaces: 'Use plain spaces',
  plainSpacesHelp:
    'Replace the non-breaking spaces some locales use with ordinary ones, for systems that reject them.',
  inputDecimal: 'Decimal mark in your amounts',
  dot: 'Dot (1,234.56)',
  comma: 'Comma (1.234,56)',
  inputLabel: 'Amounts, one per line',
  inputPlaceholder: '1234.5\n-89.99\n(250)\n1,000,000',
  outputLabel: 'Formatted',
  sample: '1234.5\n-89.99\n0.5\n(2500)\n1,000,000\n$ 42.10\n-0.001\n\n12345678.9',

  enterLocale: 'Enter a locale, such as en-US.',
  badLocale: (tag: string) =>
    `“${tag}” is not a valid locale tag. Use a form such as en-US, pt-BR or zh-Hant-TW.`,
  enterCurrency: 'Enter a three-letter currency code, such as USD.',
  badCurrency: (code: string) =>
    `“${code}” is not a currency code. Use three letters from ISO 4217, such as EUR or JPY.`,
  unknownCurrency: (code: string) => `This browser does not know the currency code ${code}.`,
  fellBack: (asked: string, used: string) =>
    `This browser has no formatting rules for ${asked}, so it used ${used}.`,
  skipped: (count: number, first: number) =>
    `${pluralize(count, 'line')} could not be read as an amount and ${count === 1 ? 'was' : 'were'} left as written. The first is line ${first}.`,
  done: (count: number) => `Formatted ${pluralize(count, 'amount')}.`,
});
