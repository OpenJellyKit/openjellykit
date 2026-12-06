import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/nato-phonetic-alphabet', {
  direction: 'Direction',
  encode: 'Text to code words',
  decode: 'Code words to text',
  digits: 'Digits',
  plainDigits: 'One, Two, Three',
  radioDigits: 'Radio (Tree, Fife, Niner)',
  wordCase: 'Code words',
  titleCase: 'Title',
  upperCase: 'Capitals',
  lowerCase: 'Lower case',
  inputLabel: 'Input',
  outputLabel: 'Spelled out',
  placeholder: 'Type text to spell out, or switch Direction and paste code words…',
  sample: 'Booking ref QX7-4BZ\nSurname Müller',
  folded: (chars: string, count: number) =>
    `${pluralize(count, 'accented letter')} spelled as the plain letter: ${chars}`,
  kept: (chars: string, count: number) =>
    `${pluralize(count, 'character')} with no code word kept as written: ${chars}`,
  unknownWords: (words: string, count: number) =>
    `${pluralize(count, 'word')} not recognised, shown as �: ${words}`,
});
