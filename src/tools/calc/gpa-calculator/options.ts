import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  courses: field.text(s.courses, s.sampleCourses, {
    multiline: true,
    placeholder: s.coursesPlaceholder,
    help: s.coursesHelp,
    maxLength: 10_000,
  }),
  scale: field.select(
    s.scale,
    { us4: s.scaleUs4, us43: s.scaleUs43, percent: s.scalePercent },
    'us4',
  ),
  weighted: field.toggle(s.weighted, false, { help: s.weightedHelp }),
  priorGpa: field.number(s.priorGpa, 0, { min: 0, max: 5, step: 0.01, help: s.priorGpaHelp }),
  priorCredits: field.number(s.priorCredits, 0, { min: 0, max: 10_000, step: 1 }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
