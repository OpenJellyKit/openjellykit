import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'social-character-counter',
  category: 'social',
  title: 'Social Media Character Counter',
  description:
    'Check a post against the character limits of X, Instagram, LinkedIn, TikTok, YouTube, Bluesky and text messages as you type.',
  intro:
    'Paste a post, caption, title or text message and see at once how it measures against each platform’s limit, how much room is left and where it runs over.\n\nX is counted the way X counts: every link as 23 characters, and Chinese, Japanese, Korean and most emoji as two. Other platforms are counted as the characters you see. For text messages you get the encoding, the number of segments and the characters that force a message into Unicode, which cuts the room per segment from 160 to 70.',
  keywords: [
    'twitter character count',
    'tweet length',
    'x character limit',
    'instagram caption length',
    'linkedin post length',
    'tiktok caption limit',
    'youtube title length',
    'sms segments',
    'text message length',
    'meta description length',
    'letter count',
    'bluesky',
  ],
  related: [
    'social/thread-splitter',
    'social/caption-formatter',
    'social/hashtag-formatter',
    'text/word-counter',
    'social/line-break-formatter',
  ],
  howItWorks: [
    'Characters are counted as grapheme clusters, so a flag, an emoji with a skin tone or an accented letter is one character, the way you see it.',
    'The X count follows X’s published weighting: links count 23, Latin, Greek and Cyrillic letters count 1, and CJK characters and most emoji count 2.',
    'Text messages are checked against the GSM-7 alphabet. One character outside it switches the whole message to Unicode, with 70 characters per message instead of 160.',
    'Everything is measured in your browser as you type. Nothing you write is sent anywhere.',
  ],
  faq: [
    {
      q: 'Why does X show a different number from the character count?',
      a: 'X weighs characters. A link counts as 23 whatever its length, and characters from Chinese, Japanese and Korean, and most emoji, count as two. This tool applies the same rules, so its X count should match what X shows. It recognises links that start with http, https or www, and bare domains on common endings such as .com or .org.',
    },
    {
      q: 'Are these limits current?',
      a: 'They were checked against each platform’s own help pages in December 2026, and the date is shown under the results. Platforms do change them, so check the platform itself before something critical such as a paid ad.',
    },
    {
      q: 'Why is my text message suddenly two messages?',
      a: 'A single character outside the standard GSM alphabet, such as an emoji, a curly quote or a letter like ł, makes the phone send the whole message as Unicode. A Unicode message holds 70 characters instead of 160, and a split one 67 per part. The results name the characters responsible.',
    },
    {
      q: 'Is the meta description limit a hard limit?',
      a: 'No. Search engines shorten a snippet by its width on screen, usually somewhere around 150 to 160 characters. It is shown as a guideline and does not count towards the over-the-limit summary.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Count characters',
    intent: 'inspect',
    relevance: 20,
  },
  limits: { maxTextBytes: 1024 * 1024 },
});
