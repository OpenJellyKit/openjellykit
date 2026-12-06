import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('security/passphrase-generator', {
  words: 'Words',
  wordsUnit: 'words',
  separator: 'Separator',
  hyphen: 'Hyphen',
  space: 'Space',
  period: 'Period',
  underscore: 'Underscore',
  none: 'None',
  capitalization: 'Capitalization',
  lower: 'lowercase',
  title: 'Title Case',
  upper: 'UPPERCASE',
  addDigit: 'Add a digit',
  addDigitHelp: 'Puts one random digit after one random word, for sites that insist on a number.',
  noun: 'passphrase',
  wordCount: (min: number, max: number) => `Choose between ${min} and ${max} words.`,
  entropy: (bits: number, listSize: number) =>
    `About ${formatNumber(bits, 0)} bits of entropy: each word is one of ${formatNumber(listSize, 0)}, picked at random.`,
  strength: (label: string) => `Strength: ${label}`,
  weak: 'weak for anything important',
  fair: 'fair for low-value accounts',
  strong: 'strong',
  veryStrong: 'very strong',
  noSeparatorNote:
    'Without a separator, word boundaries can blur, so the real figure may be slightly lower.',
});
