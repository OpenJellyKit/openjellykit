import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('social/thread-splitter', {
  inputLabel: 'Long text',
  inputPlaceholder: 'Paste the text you want to post as a thread…',
  outputLabel: 'Thread',
  sample:
    'We moved our whole team to a four-day week six months ago. Here is what actually happened, including the parts that did not work.\n\nFirst, output did not drop. Our sprint completion rate stayed within two percent of where it was before, and support response times improved slightly because people stopped answering tickets while exhausted on Friday afternoons.\n\nSecond, meetings shrank on their own. Nobody mandated it. With one day fewer, people started declining anything without an agenda, and the weekly all-hands went from ninety minutes to forty.\n\nThird, not everything was rosy. Customers in other time zones noticed the gap on Fridays, so we now rotate a small on-call group and give them a different day off.\n\nWould we go back? No. But we would plan the customer side much earlier next time. Full numbers: https://example.com/blog/four-day-week-six-months',

  platform: 'Platform',
  platformX: 'X (280, weighted)',
  platformThreads: 'Threads (500)',
  platformBluesky: 'Bluesky (300)',
  platformCustom: 'Custom limit',
  customLimit: 'Characters per post',
  breakAt: 'Break at',
  sentences: 'Sentences',
  words: 'Words',
  breakHelp: 'Sentences keeps each sentence whole where it can; words fills every post.',
  numbering: 'Numbering',
  numberEnd: 'At the end',
  numberStart: 'At the start',
  numberNone: 'None',
  numberStyle: 'Number style',
  divider: 'Between posts',
  dividerRule: 'A line',
  dividerBlank: 'Blank lines',

  numberSlash: (index: number, total: number) => `${index}/${total}`,
  numberParen: (index: number, total: number) => `(${index}/${total})`,
  styleSlash: '1/5',
  styleParen: '(1/5)',

  fitsInOne: (length: number, limit: number) =>
    `Fits in one post (${length} of ${limit}). Nothing to split.`,
  splitInto: (count: number, limit: number) =>
    `Split into ${pluralize(count, 'post')}, each within ${limit} characters including its number.`,
  limitTooSmall: (limit: number) =>
    `A limit of ${limit} leaves too little room for text once the post numbers are added. Use at least 40.`,
});
