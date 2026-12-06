import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** Keeps the address, which holds the form, to a size every browser accepts. */
export const MAX_HOLIDAY_TEXT = 20_000;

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
  includeEnd: field.toggle(s.includeEnd, true, { help: s.includeEndHelp }),
  weekend: field.select(
    s.weekend,
    { 'sat-sun': s.satSun, 'fri-sat': s.friSat, sun: s.sunOnly, none: s.noWeekend },
    'sat-sun',
  ),
  country: field.select(
    s.country,
    { none: s.noCountry, us: s.us, gb: s.gb, de: s.de, fr: s.fr },
    'us',
  ),
  holidays: field.text(s.holidays, '', {
    multiline: true,
    mono: true,
    placeholder: s.holidaysPlaceholder,
    help: s.holidaysHelp,
    maxLength: MAX_HOLIDAY_TEXT,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
