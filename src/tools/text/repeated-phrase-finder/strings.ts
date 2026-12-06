import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/repeated-phrase-finder', {
  inputLabel: 'Text',
  placeholder: 'Type or paste your text, or open a text file',
  fileTitle: 'Or open a text file',
  resultTitle: 'Repeated phrases',
  emptyHint: 'Add some text to find the phrases it repeats.',
  sample:
    'At the end of the day, our customers want software that just works. We listened to our customers and rebuilt the setup screen from scratch.\n\nThe new setup takes less than a minute. At the end of the day, a setup that takes less than a minute is one that people finish. Our customers want fewer steps, and fewer steps is what we built.',
  minWords: 'Shortest phrase',
  maxWords: 'Longest phrase',
  minCount: 'Appears at least',
  wordsUnit: 'words',
  timesUnit: 'times',
  includeCommon: 'Include phrases made only of common words',

  found: (count: number) =>
    count === 1
      ? 'One repeated phrase found.'
      : `${formatNumber(count, 0)} repeated phrases found.`,
  none: 'No phrase is repeated.',
  noWords: 'There are no words in this text yet.',
  phrase: 'Phrase',
  words: 'Words',
  times: 'Times',
  shownFirst: (shown: number, total: number) =>
    `The table shows the first ${formatNumber(shown, 0)} of ${formatNumber(total, 0)}, most frequent first.`,
  howCounted:
    'Phrases are compared without regard to case and never run across a full stop, question mark, colon, semicolon or blank line. A shorter phrase that only ever appears inside a longer listed one is left out.',
  commonHidden:
    'Phrases made only of common words, such as “of the” or “it is”, are hidden. Turn on the option above to include them.',
});
