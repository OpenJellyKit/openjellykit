import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  prefix: field.text(s.prefix, code`icon-`, {
    mono: true,
    maxLength: 40,
    placeholder: code`icon-`,
    help: s.prefixHelp,
  }),
  optimize: field.toggle(s.optimize, true, { help: s.optimizeHelp }),
  currentColor: field.toggle(s.currentColor, false, { help: s.currentColorHelp }),
  usage: field.segmented(s.usage, { inline: s.inline, external: s.external }, 'inline'),
  spriteFile: field.text(s.spriteFile, code`sprite.svg`, {
    mono: true,
    maxLength: 120,
    when: (values) => values.usage === 'external',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
