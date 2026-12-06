import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/text-repeater', {
  count: 'Repeat',
  times: 'times',
  separator: 'Between copies',
  newline: 'New line',
  space: 'Space',
  nothing: 'Nothing',
  comma: 'Comma and space',
  custom: 'Custom',
  customSeparator: 'Custom separator',
  customPlaceholder: 'For example " | " or \\t',
  customHelp: '\\t is a tab, \\n a line break and \\\\ a backslash.',
  inputLabel: 'Text to repeat',
  inputPlaceholder: 'Type a word, a line or a block of text',
  outputLabel: 'Result',
  sample: 'All work and no play makes Jack a dull boy. 🎈',
  repeated: (count: number, characters: number) =>
    `${pluralize(count, 'copy', 'copies')}, ${formatNumber(characters)} characters in all.`,
  badCount: 'Choose a number of copies from 1 to 100,000.',
  tooLong: (limitMb: number) =>
    `That would make more than ${limitMb} MB of text, which is too much to show. Choose fewer copies or a shorter text.`,
});
