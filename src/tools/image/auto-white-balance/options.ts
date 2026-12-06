import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  method: field.segmented(
    s.method,
    { 'gray-world': s.grayWorld, 'white-patch': s.whitePatch, neutral: s.neutral },
    'gray-world',
    { help: s.methodHelp },
  ),
  color: field.color(s.neutralColor, '#d8cbb4', {
    help: s.neutralHelp,
    when: (v) => v.method === 'neutral',
  }),
  strength: field.slider(s.strength, 100, { min: 0, max: 100, step: 1, unit: '%' }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
