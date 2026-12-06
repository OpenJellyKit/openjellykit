import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/join-split-lines', {
  mode: 'Mode',
  join: 'Join lines',
  split: 'Split into lines',
  separator: 'Put between lines',
  delimiter: 'Split at',
  separatorPlaceholder: 'For example , or ; or \\t',
  skipEmpty: 'Skip empty items',
  trim: 'Trim spaces around each item',
  escapes: 'Read \\t as a tab and \\n as a line break',
  escapesHelp: 'Type \\\\ for a backslash. Turn this off to use the characters exactly as typed.',
  inputLabel: 'Text',
  inputPlaceholder: 'Paste lines to join, or a list to split',
  outputLabel: 'Result',
  sample: 'Lisbon\nPorto\nCoimbra\n\nBraga\nFaro\n',
  joined: (count: number) =>
    count === 0 ? 'There were no lines to join.' : `Joined ${pluralize(count, 'line')}.`,
  splitInto: (count: number) =>
    count === 0 ? 'There was nothing to split.' : `Split into ${pluralize(count, 'line')}.`,
  noDelimiter: 'Type the text to split at, such as a comma.',
});
