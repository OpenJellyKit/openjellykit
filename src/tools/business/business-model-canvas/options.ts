import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  template: field.segmented(
    s.template,
    { business: s.business, lean: s.lean, swot: s.swot },
    'business',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type TemplateId = Options['template'];
