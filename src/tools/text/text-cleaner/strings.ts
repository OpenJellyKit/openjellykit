import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/text-cleaner', {
  stripInvisible: 'Remove non-printing characters',
  stripInvisibleHelp:
    'Control characters, zero-width spaces, soft hyphens and direction marks. Joiners that emoji need are kept.',
  trimLines: 'Trim each line',
  collapseSpaces: 'Collapse repeated spaces',
  collapseSpacesHelp: 'Runs of spaces and tabs inside a line become one space.',
  removeEmpty: 'Remove empty lines',
  dedupe: 'Remove duplicate lines',
  ignoreCase: 'Ignore case',
  ignoreWhitespace: 'Ignore spacing when comparing',
  order: 'Line order',
  orderKeep: 'Keep as is',
  orderAz: 'A to Z',
  orderZa: 'Z to A',
  orderNatural: 'Natural (2 before 10)',
  orderNaturalDesc: 'Natural, descending',
  orderShortest: 'Shortest first',
  orderLongest: 'Longest first',
  orderReverse: 'Reverse',
  orderShuffle: 'Shuffle',
  inputLabel: 'Text',
  inputPlaceholder: 'Paste the text or list to clean up',
  outputLabel: 'Cleaned',
  sample:
    '  Oslo   \n\nlisbon\n  Lisbon\nKyoto\t\t(2 stops)\n\nOslo\nBuenos  Aires​\nkyoto\t\t(2 stops)  \n',
  noLines: 'Nothing is left: every line was empty or removed.',
  summary: (before: number, after: number, duplicates: number, empty: number) => {
    const removed: string[] = [];
    if (duplicates > 0) removed.push(pluralize(duplicates, 'duplicate'));
    if (empty > 0) removed.push(`${pluralize(empty, 'empty line')}`);
    const detail = removed.length > 0 ? ` Removed ${removed.join(' and ')}.` : '';
    return `${pluralize(before, 'line')} in, ${pluralize(after, 'line')} out.${detail}`;
  },
});
