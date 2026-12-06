import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  expression: field.text(s.expression, '//item[@qty > 1]/@sku', {
    mono: true,
    maxLength: 4000,
    placeholder: s.expressionPlaceholder,
  }),
  defaultPrefix: field.text(s.defaultPrefix, 'd', {
    mono: true,
    maxLength: 40,
    help: s.defaultPrefixHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
