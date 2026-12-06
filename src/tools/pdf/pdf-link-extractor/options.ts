import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  group: field.segmented(s.group, { each: s.everyLink, address: s.byAddress }, 'each'),
  textUrls: field.toggle(s.textUrls, true, { help: s.textUrlsHelp }),
  internal: field.toggle(s.internal, true, { help: s.internalHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
