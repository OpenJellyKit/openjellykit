import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/keyword-density-checker', {
  inputLabel: 'Text',
  inputPlaceholder: 'Paste an article, a page’s HTML or a product description',
  dropFile: 'Or open a text, Markdown or HTML file',
  resultTitle: 'Keyword density',
  emptyHint: 'Paste some text to see which words and phrases it repeats most.',

  phraseLength: 'Show',
  oneWord: 'Single words',
  twoWords: '2-word phrases',
  threeWords: '3-word phrases',
  leaveOutCommon: 'Leave out common words',
  leaveOutCommonHelp:
    'Skips short English words such as “the” and “with”, and phrases that start or end with one.',
  markup: 'Read as',
  markupAuto: 'Detect',
  markupText: 'Plain text',
  markupHtml: 'HTML',
  markupHelp: 'HTML is read for its visible words; tags, scripts and styles are left out.',
  targets: 'Keywords to check',
  targetsPlaceholder: 'solar panels, battery storage',
  targetsHelp: 'Separate keywords with commas. Each is counted wherever it appears in full.',

  words: 'Words',
  distinctWords: 'Different words',
  topPhrase: 'Most repeated',
  noneRepeated: 'None',
  timesAt: (count: number, density: string) => `${pluralize(count, 'time')}, ${density}`,
  readAsHtml: 'Read as HTML',

  phrase: 'Phrase',
  keyword: 'Keyword',
  count: 'Count',
  density: 'Density',
  percent: (value: string) => `${value}%`,
  yourKeywords: 'Your keywords',
  topWords: 'Most frequent words',
  topPhrases: (words: number) => `Most frequent ${words}-word phrases`,
  shownOf: (shown: number, total: number) =>
    `Showing the top ${shown} of ${total}. Density is the count divided by all words in the text.`,
  noRepeats: 'No phrase of this length appears more than once.',
  highDensity: (keyword: string, density: string) =>
    `“${keyword}” makes up ${density}% of the words. Above about 3% a text can read as repetitive.`,
  missing: (keyword: string) => `“${keyword}” does not appear in the text.`,
  summary: (words: number, distinct: number) =>
    `${pluralize(words, 'word')}, ${pluralize(distinct, 'different word')}.`,

  noWords: 'There are no words to count in this text.',
  tooManyTargets: (max: number) => `Check up to ${max} keywords at a time.`,

  sample:
    'Solar panels on a small roof can still cover much of a household’s daytime use. The output of solar panels depends on the angle of the roof, the shade from nearby trees and the season. Battery storage lets you keep what the panels make at noon for the evening, when most homes use the most power.\n\nBefore you buy, check how much shade falls on the roof during the year. A shaded corner can lower the output of the whole string of panels. Ask the installer whether the system uses optimisers, which let each panel work on its own. Battery storage adds cost, so compare the price of a battery with what your grid supplier pays for the power you export.',
});
