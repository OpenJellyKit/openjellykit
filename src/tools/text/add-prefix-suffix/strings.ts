import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/add-prefix-suffix', {
  prefix: 'Prefix',
  prefixPlaceholder: 'Text before each line',
  suffix: 'Suffix',
  suffixPlaceholder: 'Text after each line',
  skipBlank: 'Leave blank lines alone',
  trim: 'Trim spaces from each line first',
  escapes: 'Read \\t as a tab and \\n as a line break',
  escapesHelp: 'Type \\\\ for a backslash. Turn this off to add the characters exactly as typed.',
  inputLabel: 'Lines',
  inputPlaceholder: 'Paste one item per line',
  outputLabel: 'Result',
  sample: 'apples\npears\nplums\n\ngreengages\ndamsons\n',
  changed: (count: number) =>
    count === 0 ? 'There were no lines to change.' : `Changed ${pluralize(count, 'line')}.`,
  nothingToAdd: 'Type a prefix or a suffix to add to every line.',
});
