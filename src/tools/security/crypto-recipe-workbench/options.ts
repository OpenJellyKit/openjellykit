import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  source: field.segmented(s.source, { text: s.sourceText, file: s.sourceFile }, 'text'),
  view: field.select(
    s.view,
    { auto: s.viewAuto, text: s.viewText, hex: s.viewHex, base64: s.viewBase64 },
    'auto',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
