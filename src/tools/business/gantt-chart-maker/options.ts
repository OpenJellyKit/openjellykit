import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  tasks: field.text(s.tasks, s.sample, {
    multiline: true,
    mono: true,
    maxLength: 40_000,
    help: s.tasksHelp,
  }),
  scale: field.segmented(s.scale, { day: s.days, week: s.weeks, month: s.months }, 'week'),
  workdays: field.toggle(s.workdays, true, { help: s.workdaysHelp }),
  shadeWeekends: field.toggle(s.shadeWeekends, true, {
    when: (values) => values.scale !== 'month',
  }),
  barColor: field.color(s.barColor, '#2f6fde'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
