import { field, type Fields, type FieldValues, type ToggleField } from '@/lib/fields';
import { s } from './strings';
import { TEMPLATES } from './templates';

/** Picked by default, so the page opens on a realistic file. */
const STARTERS = new Set(['node', 'vscode', 'macos', 'env']);

/** One toggle per template, keyed by its id. */
export const templateFields: Record<string, ToggleField> = Object.fromEntries(
  TEMPLATES.map((template) => [
    template.id,
    field.toggle(template.label, STARTERS.has(template.id)),
  ]),
);

export const fields = {
  ...templateFields,
  custom: field.text(s.custom, '', {
    multiline: true,
    mono: true,
    maxLength: 20_000,
    placeholder: s.customPlaceholder,
    help: s.customHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
