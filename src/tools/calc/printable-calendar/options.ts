import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  view: field.segmented(s.view, { month: s.oneMonth, year: s.wholeYear }, 'month'),
  year: field.number(s.year, 2026, { min: 1, max: 9999, step: 1 }),
  month: field.select(
    s.month,
    {
      '1': s.january,
      '2': s.february,
      '3': s.march,
      '4': s.april,
      '5': s.may,
      '6': s.june,
      '7': s.july,
      '8': s.august,
      '9': s.september,
      '10': s.october,
      '11': s.november,
      '12': s.december,
    },
    '3',
    { when: (values) => values.view === 'month' },
  ),
  weekStart: field.select(
    s.weekStart,
    { monday: s.monday, sunday: s.sunday, saturday: s.saturday },
    'monday',
  ),
  weekNumbers: field.toggle(s.weekNumbers, false),
  orientation: field.segmented(
    s.orientation,
    { landscape: s.landscape, portrait: s.portrait },
    'landscape',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
