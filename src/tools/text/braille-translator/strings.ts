import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/braille-translator', {
  direction: 'Direction',
  encode: 'Text to Braille',
  decode: 'Braille to text',
  capitals: 'Capitals',
  markCapitals: 'Mark them',
  ignoreCapitals: 'Leave out',
  capitalsHelp: 'Leaving capital signs out gives shorter Braille, read back in lower case.',
  inputLabel: 'Input',
  outputLabel: 'Translation',
  placeholder: 'Type text to turn into Braille, or switch Direction and paste Braille cells…',
  sample: 'Hello, World! The NEW café opens at 9:30 on 12 May.',
  folded: (chars: string, count: number) =>
    `${pluralize(count, 'accented letter')} written as the plain letter: ${chars}`,
  kept: (chars: string, count: number) =>
    `${pluralize(count, 'character')} with no grade 1 Braille sign kept as written: ${chars}`,
  unknownCells: (cells: string, count: number) =>
    `${pluralize(count, 'cell')} not recognised, shown as �: ${cells}`,
});
