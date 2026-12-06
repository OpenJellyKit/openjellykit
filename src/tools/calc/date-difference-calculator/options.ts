import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  start: field.text(s.startDate, '2026-01-01', {
    mono: true,
    placeholder: s.datePlaceholder,
    help: s.dateHelp,
    maxLength: 32,
  }),
  end: field.text(s.endDate, '2026-12-31', {
    mono: true,
    placeholder: s.datePlaceholder,
    maxLength: 32,
  }),
  includeEnd: field.toggle(s.includeEnd, false, { help: s.includeEndHelp }),
  weekend: field.select(
    s.weekend,
    { 'sat-sun': s.satSun, 'fri-sat': s.friSat, sun: s.sunOnly, none: s.noWeekend },
    'sat-sun',
  ),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
