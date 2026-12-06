import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/px-rem-em-converter', {
  value: 'Value',
  from: 'Unit',
  px: 'px',
  rem: 'rem',
  em: 'em',
  root: 'Root font size',
  rootHelp: 'What 1rem is: the font size of the html element. Browsers default to 16px.',
  parent: 'Parent font size',
  parentHelp: 'What 1em is: the font size of the element’s parent, for most properties.',
  list: 'Convert a list',
  listHelp:
    'Numbers in the unit chosen above, separated by commas, spaces or lines. Add px, rem or em to a number to override the unit.',
  listPlaceholder: '4, 8, 12, 16, 24, 1.5rem',
  sample: '4, 8, 12, 14, 16, 18, 20, 24, 32, 40, 48, 64',
  formTitle: 'Convert',
  resultTitle: 'Result',
  summary: (px: string, rem: string, em: string) => `${px} = ${rem} = ${em}`,
  inPixels: 'Pixels',
  inRem: 'rem',
  inEm: 'em',
  table: 'List',
  colPx: 'px',
  colRem: 'rem',
  colEm: 'em',
  notANumber: (token: string) =>
    `“${token}” is not a number. Write values such as 24, 1.5rem or 12px.`,
  tooMany: (max: number) => `The list can hold up to ${max} values.`,
  emNote:
    'For font-size itself, em is relative to the parent’s font size. For other properties such as padding, em is relative to the element’s own font size, so set the parent size to that.',
});
