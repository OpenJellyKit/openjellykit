import { formatFixed, formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/letter-frequency', {
  alphabet: 'Letters',
  latin: 'A to Z',
  anyScript: 'Any script',
  alphabetHelp:
    'A to Z counts accented letters as their plain letter; any script counts every letter as written.',
  sort: 'Order',
  byCount: 'Most frequent first',
  byLetter: 'Alphabetical',
  bigrams: 'Show letter pairs',
  inputLabel: 'Text',
  placeholder: 'Paste a cryptogram, a passage or any text to count its letters…',
  sample:
    'Gur dhvpx oebja sbk whzcf bire gur ynml qbt. Guvf fragrapr vf rapbqrq jvgu EBG13; pbhag vgf yrggref naq pbzcner gurz jvgu gur hfhny serdhrapvrf bs Ratyvfu.',
  fileTitle: 'Or open a text file',
  resultTitle: 'Letter frequency',
  emptyHint: 'Type, paste or open some text to count how often each letter appears.',
  summary: (letters: number, distinct: number) =>
    `${pluralize(letters, 'letter')} counted, ${formatNumber(distinct, 0)} different.`,
  noLetters: 'There are no letters to count in this text.',
  overview: 'Overview',
  lettersCounted: 'Letters counted',
  distinct: 'Different letters',
  mostCommon: 'Most common',
  mostCommonHint: (share: string) => `${share} of all letters`,
  coincidence: 'Index of coincidence',
  coincidenceHint: 'About 0.067 for English, 0.038 for random letters',
  letterTable: 'Letters',
  pairTable: 'Most common letter pairs',
  letterColumn: 'Letter',
  pairColumn: 'Pair',
  countColumn: 'Count',
  shareColumn: 'Share',
  percent: (value: number) => `${formatFixed(value, 2)}%`,
  ignored: (count: number) =>
    `${pluralize(count, 'letter')} outside A to Z, such as ß, æ or letters of other scripts, ${count === 1 ? 'was' : 'were'} not counted. Choose Any script to include them.`,
  pairsShown: (shown: number, total: number) =>
    `The ${formatNumber(shown, 0)} most common of ${formatNumber(total, 0)} different pairs are shown.`,
  lettersShown: (shown: number, total: number) =>
    `The ${formatNumber(shown, 0)} most common of ${formatNumber(total, 0)} different letters are shown.`,
});
