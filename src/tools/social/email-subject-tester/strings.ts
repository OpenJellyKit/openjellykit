import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/email-subject-tester', {
  inputLabel: 'Subject lines',
  inputPlaceholder: 'One subject line per line. Several lines are compared side by side.',
  sample:
    'Your December reading list is here 📚\nLAST CHANCE!!! 50% off everything – act now\nRe: quick question about your order\nHi {{first_name}}, three recipes for a slow Sunday',
  preheader: 'Preview text',
  preheaderHelp:
    'The line many inboxes show after the subject. Leave it empty to see what happens without one.',
  preheaderPlaceholder: 'Optional: the preheader of the email',
  resultTitle: 'Report',
  emptyHint:
    'Type or paste a subject line to see how it reads in an inbox and what may hold it back.',

  noSubject: 'Type at least one subject line.',

  characters: 'Characters',
  words: 'Words',
  emoji: 'Emoji',
  flagged: 'Flagged phrases',
  previewTitle: 'How it may look in an inbox',
  phoneSubject: 'Phone, subject',
  phonePreview: 'Phone, preview line',
  desktopRow: 'Desktop, one row',
  previewHint: (chars: number) => `About ${pluralize(chars, 'character')} fit; it varies by app`,
  noPreheader: '(first words of the email body)',
  checksTitle: 'Checks',
  caveat:
    'Spam filters judge mostly the sender’s reputation, authentication and how people react to past emails. Words in a subject are one small signal among many, so treat these as prompts to think, not verdicts.',

  lengthLabel: 'Length',
  lengthEmpty: 'Empty: most inboxes show “(no subject)”.',
  lengthShort: (n: number) =>
    `${pluralize(n, 'character')}: very short. It may not say enough to earn the open.`,
  lengthGood: (n: number) => `${pluralize(n, 'character')}: fits on most phones without being cut.`,
  lengthPhoneCut: (n: number, fit: number) =>
    `${pluralize(n, 'character')}: likely cut on phones after about ${fit}. Put the important words first.`,
  lengthLong: (n: number) =>
    `${pluralize(n, 'character')}: likely cut in most inboxes, desktop included.`,

  capsLabel: 'Capitals',
  capsNone: 'No words in all capitals.',
  capsSome: (words: string) =>
    `In all capitals: ${words}. Fine for an acronym; shouting otherwise.`,
  capsAll: 'The whole subject is in capitals, which reads as shouting and is a common spam signal.',

  punctuationLabel: 'Punctuation',
  punctuationOk: 'No repeated exclamation or question marks.',
  punctuationMany: (marks: number) =>
    `${pluralize(marks, 'exclamation mark')}. More than one is a common spam signal.`,
  punctuationRun: (run: string) => `“${run}” in a row looks pushy and is a common spam signal.`,

  emojiLabel: 'Emoji',
  emojiNone: 'None.',
  emojiSome: (n: number) =>
    `${pluralize(n, 'emoji', 'emoji')}. Can help a subject stand out; check that it reads well without them, since some apps show a box.`,
  emojiMany: (n: number) =>
    `${pluralize(n, 'emoji', 'emoji')}. More than three crowds the subject and can look like promotion.`,

  phrasesLabel: 'Phrases',
  phrasesNone: 'No phrases from the list of common spam triggers.',
  phrasesPromo: (list: string) =>
    `Promotional: ${list}. Usually fine in moderation for subscribers who expect offers.`,
  phrasesRisky: (list: string) =>
    `Often seen in scams: ${list}. These can trip filters and worry readers.`,
  joinList: (items: string[]) => items.map((item) => `“${item}”`).join(', '),

  replyLabel: 'Prefix',
  replyFake: (prefix: string) =>
    `Starts with “${prefix}”. In a newsletter this pretends to be a reply or forward, which readers and filters both distrust.`,

  currencyLabel: 'Money',
  currencyRun: 'Repeated currency symbols look like spam.',

  mergeLabel: 'Merge tag',
  mergeFound: (tag: string) =>
    `Contains ${tag}. Send a test: if it is not filled in, readers will see it as written.`,

  spacingLabel: 'Spacing',
  spacingIssue: 'Spaces at the start or end, or two spaces in a row. Most inboxes squash them.',

  summaryClean: 'Nothing to change: this subject reads well.',
  summaryIssues: (n: number) => `${pluralize(n, 'thing')} worth a second look.`,
  summaryMany: (lines: number) => `${lines} subject lines compared.`,

  compareTitle: 'Side by side',
  colSubject: 'Subject',
  colCharacters: 'Characters',
  colPhone: 'On a phone',
  colIssues: 'Things to check',
  fits: 'Fits',
  cut: 'Cut',
  detailTitle: (n: number) => `Line ${n}`,
  moreLines: (shown: number, total: number) =>
    `Showing the first ${shown} of ${total} subject lines.`,
  ellipsis: '…',
  // Matched against subjects as whole words, in lower case; separated by |. Wording that is
  // normal in offers but adds up, then wording far more common in scams. Written for this tool.
  promoPhrases:
    'free|act now|buy now|order now|shop now|limited time|last chance|only today|today only|ends tonight|don’t miss|hurry|sale|% off|discount|save big|lowest price|best price|cheap|bargain|bonus|giveaway|special offer|special promotion|exclusive deal|deal of the day|click here|click below|call now|apply now|sign up free|no obligation|no cost|no fees|risk-free|risk free|satisfaction guaranteed|guaranteed|amazing|incredible|unbelievable|once in a lifetime|100%',
  riskyPhrases:
    'you won|you’ve won|you have won|winner|congratulations|claim your prize|prize|cash|earn money|make money|extra income|work from home|double your|get paid|get rich|million dollars|miracle|lose weight|weight loss|pre-approved|credit card|loan|debt|refinance|crypto|bitcoin|investment opportunity|dear friend|this is not spam|not spam|not junk|verify your account|confirm your account|account suspended|account has been|password|final notice|urgent|action required|immediate action',
  previewJoin: (subject: string, preview: string) => `${subject} – ${preview}`,
});
