import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  pattern: field.select(
    s.pattern,
    {
      email: s.emailName,
      url: s.urlName,
      ipv4: s.ipv4Name,
      isoDate: s.isoDateName,
      time: s.timeName,
      hexColor: s.hexColorName,
      uuid: s.uuidName,
      e164: s.e164Name,
      usZip: s.usZipName,
      ukPostcode: s.ukPostcodeName,
      caPostal: s.caPostalName,
    },
    'email',
  ),
  mode: field.segmented(s.mode, { find: s.find, lines: s.lines }, 'find', { help: s.modeHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
