import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const amount = (label: string, initial: number, help?: string) =>
  field.number(label, initial, help ? { min: 0, step: 100, help } : { min: 0, step: 100 });

export const fields = {
  cash: amount(s.cash, 12_000, s.cashHelp),
  investments: amount(s.investments, 35_000, s.investmentsHelp),
  retirement: amount(s.retirement, 80_000),
  property: amount(s.property, 320_000, s.propertyHelp),
  vehicles: amount(s.vehicles, 15_000),
  otherAssets: amount(s.otherAssets, 0, s.otherAssetsHelp),
  mortgage: amount(s.mortgage, 210_000),
  vehicleLoans: amount(s.vehicleLoans, 8_000),
  studentLoans: amount(s.studentLoans, 14_000),
  creditCards: amount(s.creditCards, 2_500),
  otherDebts: amount(s.otherDebts, 0, s.otherDebtsHelp),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;

export const ASSET_KEYS = [
  'cash',
  'investments',
  'retirement',
  'property',
  'vehicles',
  'otherAssets',
] as const satisfies readonly (keyof Inputs)[];

export const LIABILITY_KEYS = [
  'mortgage',
  'vehicleLoans',
  'studentLoans',
  'creditCards',
  'otherDebts',
] as const satisfies readonly (keyof Inputs)[];
