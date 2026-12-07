import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const HORIZON_LABELS = {
  '6': s.horizon6,
  '12': s.horizon12,
  '18': s.horizon18,
  '24': s.horizon24,
} as const;

export type HorizonChoice = keyof typeof HORIZON_LABELS;

export const CURRENCY_LABELS = {
  USD: s.currencyUsd,
  EUR: s.currencyEur,
  GBP: s.currencyGbp,
  CAD: s.currencyCad,
  AUD: s.currencyAud,
  JPY: s.currencyJpy,
  INR: s.currencyInr,
} as const;

export type CurrencyCode = keyof typeof CURRENCY_LABELS;

export const EXPORT_LABELS = {
  csv: s.exportCsv,
  json: s.exportJson,
} as const;

export type ExportFormat = keyof typeof EXPORT_LABELS;

export const fields = {
  horizon: field.select(s.horizonLabel, HORIZON_LABELS, '12'),
  currency: field.select(s.currencyLabel, CURRENCY_LABELS, 'USD'),
  exportFormat: field.select(s.exportFormatLabel, EXPORT_LABELS, 'csv'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
