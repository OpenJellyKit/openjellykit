import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/headline-analyzer', {
  inputLabel: 'Headlines',
  inputPlaceholder: 'Type a headline, or several, one per line, to compare them',
  resultTitle: 'Analysis',
  emptyHint: 'Type a headline to see its score and what would make it stronger.',
  sample:
    'How to Grow Tomatoes on a Balcony: 7 Mistakes to Avoid\nTomato growing tips\nThe Surprising Reason Your Balcony Tomatoes Keep Splitting',

  goal: 'Written for',
  goalSearch: 'Search results',
  goalSocial: 'Social posts',
  goalHelp: 'Search results cut titles at about 60 characters; social feeds allow a little more.',

  score: 'Score',
  scoreOutOf: (score: number) => `${score} / 100`,
  words: 'Words',
  characters: 'Characters',
  headline: 'Headline',
  ranking: 'Your headlines, best first',
  detailsFor: (headline: string) => `Breakdown for “${headline}”`,
  breakdown: 'Breakdown',
  points: (got: number, max: number) => `${got} of ${max}`,

  wordCount: 'Length in words',
  charCount: 'Length in characters',
  commonShare: 'Common words',
  powerWords: 'Power words',
  emotionalWords: 'Emotional words',
  readability: 'Easy to read',
  form: 'Form',

  wordsIdeal: (n: number) => `${pluralize(n, 'word')}. Six to twelve words is the sweet spot.`,
  wordsShort: (n: number) =>
    `${pluralize(n, 'word')}. Short headlines can leave out what the reader gets; try six to twelve.`,
  wordsLong: (n: number) =>
    `${pluralize(n, 'word')}. Long headlines get skimmed; try cutting to twelve or fewer.`,
  charsSearchIdeal: (n: number) =>
    `${pluralize(n, 'character')}. Fits in a search result without being cut.`,
  charsSearchShort: (n: number) =>
    `${pluralize(n, 'character')}. It fits, but there is room for more detail (up to about 60).`,
  charsSearchLong: (n: number) =>
    `${pluralize(n, 'character')}. Search results usually cut titles after about 60 characters.`,
  charsSocialIdeal: (n: number) => `${pluralize(n, 'character')}. A comfortable length for a feed.`,
  charsSocialShort: (n: number) =>
    `${pluralize(n, 'character')}. Very short; a few more words could say what is in it for the reader.`,
  charsSocialLong: (n: number) =>
    `${pluralize(n, 'character')}. Long for a feed; the end may be hidden behind “more”.`,
  commonBalanced: (pct: number) =>
    `${pct}% of the words are common ones like “the” and “to”, which keeps it natural.`,
  commonFew: (pct: number) =>
    `Only ${pct}% common words; it may read like a list of keywords rather than a sentence.`,
  commonMany: (pct: number) => `${pct}% common words; swap some for specific nouns and verbs.`,
  powerFound: (list: string) => `Found: ${list}.`,
  powerNone: 'None found. Words such as “proven”, “secret” or “essential” add urgency or weight.',
  emotionalFound: (list: string) => `Found: ${list}.`,
  emotionalNone:
    'None found. A word that carries feeling, such as “surprising” or “love”, draws people in.',
  readEasy: (avg: string) => `Short words (${avg} syllables on average) are quick to take in.`,
  readMedium: (avg: string) => `Fairly long words (${avg} syllables on average).`,
  readHard: (avg: string) => `Long words (${avg} syllables on average) slow the reader down.`,
  formNumber: 'Has a number, which promises something concrete.',
  formHowTo: 'Starts as a how-to or a question, which tells readers what they will learn.',
  formYou: 'Speaks to the reader with “you” or “your”.',
  formNone: 'Try a number (“7 ways”), a how-to or a question, or address the reader as “you”.',
  shouting: 'Written in capitals, which reads as shouting. Use title case or sentence case.',
  exclamations: 'More than one exclamation mark tends to look like spam.',

  verdictGreat: (score: number) => `Strong headline: ${score} out of 100.`,
  verdictGood: (score: number) => `Good headline: ${score} out of 100, with room to improve.`,
  verdictWeak: (score: number) => `Weak headline: ${score} out of 100. See the suggestions below.`,
  compared: (count: number, best: number) =>
    `${pluralize(count, 'headline')} compared. The best scores ${best} out of 100.`,
  heuristic:
    'The score is a rule of thumb built from length, word choice and form. It cannot predict how a particular audience will respond, so test real headlines when you can.',

  tooMany: (max: number) => `Compare up to ${max} headlines at a time.`,
  noHeadline: 'Type a headline with at least one word.',

  /* Original lists, kept short on purpose: they nudge, they do not judge. */
  powerList:
    'proven secret essential ultimate instant free new now exclusive limited guaranteed simple easy quick fast best complete definitive powerful effortless breakthrough hidden insider critical urgent today step-by-step everything never always must avoid stop mistake mistakes warning truth revealed results boost master unlock hacks hack tested expert science-backed little-known rare',
  emotionalList:
    'love hate fear afraid surprising surprised shocking amazing incredible beautiful heartbreaking happy happier sad lonely angry furious proud brave inspiring hopeful worried anxious painful joy delight delightful stunning terrifying weird strange unexpected unbelievable heartwarming embarrassing regret dream dreams bold calm cozy wild remarkable honest brutal gorgeous',
});
