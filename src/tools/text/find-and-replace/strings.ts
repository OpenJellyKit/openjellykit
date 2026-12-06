import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/find-and-replace', {
  find: 'Find',
  findPlaceholder: 'Text or pattern to look for',
  replace: 'Replace with',
  replacePlaceholder: 'Leave empty to delete matches',
  regex: 'Regular expression',
  regexHelp: 'Use $1, $<name> or $& in the replacement to insert what was matched.',
  matchCase: 'Match case',
  wholeWord: 'Whole words only',
  inputLabel: 'Text',
  inputPlaceholder: 'Paste the text to search',
  outputLabel: 'Result',
  sample:
    'Invoice 2026-03 for Acme Ltd\nContact: ana.silva@acme.example\nDue date: 2026-04-15\nNote: acme pays by transfer; ACME Ltd is the parent company.',
  enterFind: 'Type what to find to see the replacements.',
  replaced: (count: number) => `Replaced ${pluralize(count, 'match', 'matches')}.`,
  noMatches: 'No matches. The text is unchanged.',
  invalidPattern: 'That is not a valid regular expression.',
  tooSlow: 'This pattern took too long and was stopped.',
  tooSlowDetail:
    'Nested or overlapping repeats, such as (a+)+, can take exponential time. Simplify the pattern.',
  tooLong: 'The result would be too long. Use a shorter replacement or fewer matches.',
});
