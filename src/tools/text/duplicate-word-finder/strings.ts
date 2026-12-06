import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/duplicate-word-finder', {
  inputLabel: 'Text',
  placeholder: 'Type or paste your text, or open a text file',
  fileTitle: 'Or open a text file',
  resultTitle: 'Findings',
  emptyHint: 'Add some text to find doubled words and the words you use most.',
  sample:
    'Our new office opens on Monday. The the move itself will take two days, and we we ask everyone to pack their desks by Friday evening.\n\nThe office has more meeting rooms, a bigger kitchen and a quiet room. The kitchen will be stocked from the first day, and the quiet room can be booked like any meeting room. Please book meeting rooms through the calendar, not at the door.',
  includeCommon: 'Include common words in the most used list',

  foundDoubled: (count: number) =>
    count === 1 ? 'One doubled word found.' : `${formatNumber(count, 0)} doubled words found.`,
  noneDoubled: 'No doubled words found.',
  noWords: 'There are no words in this text yet.',
  doubledTitle: 'Doubled words',
  line: 'Line',
  doubled: 'Doubled',
  context: 'In context',
  repeatedTimes: (word: string, times: number) => `${word} ×${formatNumber(times, 0)}`,
  shownFirst: (shown: number, total: number) =>
    `The table shows the first ${formatNumber(shown, 0)} of ${formatNumber(total, 0)}.`,
  highlightTitle: 'Your text, with doubled words marked',
  tooLongToMark: (limit: number) =>
    `A marked-up copy of the text is shown for texts up to ${formatNumber(limit, 0)} characters. Use the line numbers in the table instead.`,
  legitimateNote:
    'Some doubles are correct English, such as “had had” or “that that”. Words separated by punctuation (“no, no”) are not flagged.',

  overusedTitle: 'Most used words',
  overusedTitleExcluding: 'Most used words, common words left out',
  word: 'Word',
  count: 'Count',
  share: 'Share',
  percent: (value: string) => `${value}%`,
  noOverused: 'No word appears more than once.',
  ellipsis: '…',
});
