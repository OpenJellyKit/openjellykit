import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'thread-splitter',
  category: 'social',
  title: 'Thread Splitter',
  description:
    'Split long text into numbered posts that each fit the character limit of X, Threads, Bluesky or a limit you set.',
  intro:
    'Paste an essay, an announcement or a long reply and get it back as a thread: a series of posts, each within the limit, numbered 1/5, 2/5 and so on.\n\nPosts break at the end of a sentence where they can, so no thought is cut in half; switch to word breaks to fill every post to the brim. Links are never cut, and on X each one counts as 23 characters, the way X counts it. The number added to each post is included in its length, so every post fits as it is.',
  keywords: [
    'tweet splitter',
    'twitter thread maker',
    'tweetstorm',
    'split text into tweets',
    'x thread',
    'threads app',
    'bluesky thread',
    'long post',
    'chunk text',
    'character limit',
  ],
  related: [
    'social/social-character-counter',
    'social/caption-formatter',
    'social/line-break-formatter',
    'social/hashtag-formatter',
    'text/word-counter',
  ],
  howItWorks: [
    'The text is broken into sentences with your browser’s own sentence rules, which also handle Chinese and Japanese full stops.',
    'Sentences are added to a post until the next one would not fit. A sentence longer than a whole post is split between words, and a single word longer than a post is split between characters.',
    'Room for the post number is kept free in every post, so a numbered post never runs over.',
    'For X, links count as 23 and CJK characters and most emoji as 2, as X counts them. Threads, Bluesky and custom limits count the characters you see.',
  ],
  faq: [
    {
      q: 'Does the post number count towards the limit?',
      a: 'Yes. Each post is kept short enough that it still fits once its number, such as " 3/12", is added. If you turn numbering off, the full limit is used for text.',
    },
    {
      q: 'Will it cut a link in half?',
      a: 'No. A link is treated as one unbreakable piece. On X it counts as 23 characters whatever its real length, so even a very long link fits in a post.',
    },
    {
      q: 'Does it post the thread for me?',
      a: 'No. It only prepares the text. Copy each post into the app yourself; nothing is sent anywhere and the tool has no access to your accounts.',
    },
    {
      q: 'How long can the text be?',
      a: 'Up to 512 KB, which is roughly 80,000 words, far more than any thread. A custom limit can be set anywhere from 40 to 5,000 characters per post.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/markdown'],
    maxFiles: 1,
    action: 'Split into a thread',
    intent: 'organize',
    relevance: 25,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 512 * 1024 },
});
