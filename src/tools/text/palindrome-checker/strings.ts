import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/palindrome-checker', {
  compare: 'Compare',
  lettersOnly: 'Letters and digits',
  everything: 'Every character',
  compareHelp:
    'Letters and digits ignores case, spaces and punctuation; every character compares the text exactly as written.',
  foldAccents: 'Ignore accents',
  foldAccentsHelp: 'Treat é as e, ñ as n and so on.',
  eachLine: 'Check each line separately',
  inputLabel: 'Text to check',
  placeholder: 'Type a word, a phrase or a list with one candidate per line…',
  sample: 'A man, a plan, a canal: Panama!',
  resultTitle: 'Verdict',
  emptyHint: 'Type or paste a word or phrase to see whether it reads the same backwards.',
  yes: 'Yes, it is a palindrome.',
  no: 'No, it is not a palindrome.',
  nothingToCompare:
    'There are no letters or digits to compare. Choose Every character to compare spaces and punctuation too.',
  details: 'Details',
  compared: 'Compared',
  backwards: 'Backwards',
  length: 'Characters compared',
  firstDifference: 'First difference',
  difference: (position: number, front: string, back: string) =>
    `Character ${formatNumber(position, 0)} is “${front}”, but character ${formatNumber(position, 0)} from the end is “${back}”.`,
  longest: 'Longest palindrome inside',
  longestNone: 'None longer than one character.',
  longestHint: (count: number) => `${pluralize(count, 'character')} compared`,
  linesSummary: (palindromes: number, checked: number) =>
    `${formatNumber(palindromes, 0)} of ${pluralize(checked, 'line')} ${checked === 1 ? 'is a palindrome' : 'are palindromes'}.`,
  linesNone: 'No line has letters or digits to compare.',
  lineTable: 'Lines',
  lineColumn: 'Line',
  textColumn: 'Text',
  verdictColumn: 'Palindrome',
  lineYes: 'Yes',
  lineNo: 'No',
  lineSkipped: 'Nothing to compare',
  linesShown: (shown: number, total: number) =>
    `Showing the first ${formatNumber(shown, 0)} of ${pluralize(total, 'line')}; the count above covers them all.`,
});
