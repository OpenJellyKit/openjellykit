import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  lastmod: field.segmented(
    s.lastmod,
    { none: s.lastmodNone, today: s.lastmodToday, date: s.lastmodDate },
    'none',
    { help: s.defaultsHelp },
  ),
  lastmodValue: field.text(s.lastmodValue, '', {
    mono: true,
    maxLength: 40,
    placeholder: '2026-12-01',
    help: s.lastmodHelp,
    when: (values) => values.lastmod === 'date',
  }),
  changefreq: field.select(
    s.changefreq,
    {
      omit: s.omit,
      always: s.always,
      hourly: s.hourly,
      daily: s.daily,
      weekly: s.weekly,
      monthly: s.monthly,
      yearly: s.yearly,
      never: s.never,
    },
    'omit',
  ),
  priority: field.select(
    s.priority,
    {
      omit: s.omit,
      '1.0': '1.0',
      '0.9': '0.9',
      '0.8': '0.8',
      '0.7': '0.7',
      '0.6': '0.6',
      '0.5': '0.5',
      '0.4': '0.4',
      '0.3': '0.3',
      '0.2': '0.2',
      '0.1': '0.1',
      '0.0': '0.0',
    },
    'omit',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
