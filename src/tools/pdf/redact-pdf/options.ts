import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/**
 * How a redaction is written. Kept here, free of React, so a preset route can
 * be checked against them. The boxes themselves are not options: they are
 * drawn on the document.
 */
export const fields = {
  fill: field.segmented(s.fill, { black: s.fillBlack, white: s.fillWhite }, 'black'),
  label: field.text(s.label, '', {
    maxLength: 24,
    placeholder: s.labelPlaceholder,
    help: s.labelHelp,
  }),
  dpi: field.select(
    s.dpi,
    { '150': s.dpiChoice(150), '200': s.dpiChoice(200), '300': s.dpiChoice(300) },
    '200',
    { help: s.dpiHelp },
  ),
  flattenAll: field.toggle(s.flattenAll, false, { help: s.flattenAllHelp }),
  stripMetadata: field.toggle(s.stripMetadata, true, { help: s.stripMetadataHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
