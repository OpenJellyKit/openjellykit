import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('social/social-character-counter', {
  inputLabel: 'Your post',
  placeholder: 'Type or paste a post, caption, title or text message…',
  emptyHint: 'Type or paste text to see how it measures against each platform’s limit.',
  sample:
    'Three things I learned shipping our first app this year 🚀\n\n1. Talk to users before you write code.\n2. Ship small, ship often.\n3. Write the docs while you still remember why.\n\nFull write-up: https://example.com/blog/first-app-lessons-learned-2026\n\n#buildinpublic #startups #indiedev',
  resultTitle: 'Character counts',

  overview: 'Overview',
  characters: 'Characters',
  charactersHint: 'As a reader sees them: an emoji or an accented letter is one.',
  xWeighted: 'X count',
  xWeightedHint: 'Links count 23; CJK and most emoji count 2.',
  words: 'Words',
  lines: 'Lines',
  hashtags: 'Hashtags',
  utf16: 'UTF-16 units',
  utf16Hint: 'What some apps and databases count. An emoji is often 2 or more.',

  limitsTitle: 'Against each limit',
  platform: 'Platform and field',
  used: 'Used',
  limit: 'Limit',
  left: 'Left',
  status: 'Status',
  fits: 'Fits',
  overBy: (count: string) => `Over by ${count}`,
  mayBeCut: 'May be cut',
  guideline: (limit: string) => `about ${limit}`,

  xPost: 'X post',
  threadsPost: 'Threads post',
  blueskyPost: 'Bluesky post',
  instagramCaption: 'Instagram caption',
  instagramHashtags: 'Instagram hashtags',
  instagramBio: 'Instagram bio',
  linkedinPost: 'LinkedIn post',
  linkedinHeadline: 'LinkedIn headline',
  tiktokCaption: 'TikTok caption',
  youtubeTitle: 'YouTube title',
  youtubeDescription: 'YouTube description',
  pinterestDescription: 'Pinterest pin description',
  metaDescription: 'Search snippet (meta description)',

  smsTitle: 'Text message (SMS)',
  smsEncoding: 'Encoding',
  gsm: 'GSM-7 (standard)',
  ucs2: 'UCS-2 (Unicode)',
  smsUnits: 'Length',
  septets: (count: number) => pluralize(count, 'septet'),
  codeUnits: (count: number) => pluralize(count, 'code unit'),
  segments: 'Segments',
  segmentsValue: (count: number) => pluralize(count, 'segment'),
  perSegment: 'Room per segment',
  perSegmentValue: (single: number, multi: number) =>
    `${single} in a single message, ${multi} each once it is split`,
  leftInSegment: 'Left in the last segment',
  ucs2Because: (chars: string) =>
    `Sent as Unicode because of ${chars}. Replacing them with plain characters roughly doubles the room per segment.`,
  extendedChars: (chars: string) => `${chars} each take two places in a standard text message.`,

  summaryFits: (count: string) => `${count} characters. Fits every limit listed.`,
  summaryOver: (count: string, platforms: number) =>
    `${count} characters. Over the limit for ${pluralize(platforms, 'platform field')}.`,
  limitsAsOf: (date: string) =>
    `Limits as published by each platform, checked ${date}. X uses its own weighted count; the others are counted as the characters you see, and some apps count an emoji as two, so leave a little room near a limit.`,
});
