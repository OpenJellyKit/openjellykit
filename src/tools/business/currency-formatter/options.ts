import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  locale: field.text(s.locale, 'en-US', {
    placeholder: s.localePlaceholder,
    mono: true,
    maxLength: 64,
    help: s.localeHelp,
  }),
  currency: field.text(s.currency, 'USD', {
    placeholder: 'USD',
    mono: true,
    maxLength: 3,
    help: s.currencyHelp,
  }),
  display: field.select(
    s.display,
    { symbol: s.symbol, narrowSymbol: s.narrowSymbol, code: s.code, name: s.name },
    'symbol',
  ),
  negatives: field.segmented(
    s.negatives,
    { standard: s.minusSign, accounting: s.accounting },
    'standard',
    { help: s.negativesHelp },
  ),
  decimals: field.select(
    s.decimals,
    { auto: s.decimalsAuto, '0': '0', '1': '1', '2': '2', '3': '3', '4': '4' },
    'auto',
  ),
  grouping: field.toggle(s.grouping, true),
  plainSpaces: field.toggle(s.plainSpaces, false, { help: s.plainSpacesHelp }),
  inputDecimal: field.segmented(s.inputDecimal, { dot: s.dot, comma: s.comma }, 'dot'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
