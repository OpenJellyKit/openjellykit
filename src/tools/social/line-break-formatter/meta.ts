import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'line-break-formatter',
  category: 'social',
  title: 'Line Break Formatter for Social Posts',
  description:
    'Stop social apps from squashing your paragraphs: fill each empty line with an invisible character before you paste.',
  intro:
    'You write a post with space between the paragraphs, paste it into Instagram, Facebook or LinkedIn, and the gaps vanish into one dense block. This tool keeps them by putting a character that looks blank on every empty line, so the app no longer sees the line as empty.\n\nIt also trims the trailing spaces that often trigger the problem. Your words, emoji and hashtags are otherwise left exactly as you typed them; choose whether to keep every empty line or squeeze each run down to one, and which blank character to use.',
  keywords: [
    'keep spacing',
    'paragraph breaks',
    'empty lines',
    'linkedin formatting',
    'facebook post spacing',
    'instagram line spacing',
    'invisible space',
    'blank character',
    'line spacer',
  ],
  related: [
    'social/caption-formatter',
    'social/social-character-counter',
    'social/thread-splitter',
    'text/trim-whitespace',
  ],
  faq: [
    {
      q: 'Which apps does this help with?',
      a: 'Any app whose post box drops or merges empty lines. Instagram captions are the best-known case; some people see the same with Facebook posts and LinkedIn posts or comments, depending on the device they post from.',
    },
    {
      q: 'Does it change anything other than the empty lines?',
      a: 'Only spaces at the ends of lines and empty lines at the very start or end are removed. Everything else, including hashtags, stays where you put it. To gather and de-duplicate closing hashtags as well, switch on hashtag tidying.',
    },
    {
      q: 'Which blank character should I pick?',
      a: 'Start with the Braille blank (U+2800): it shows as empty space nearly everywhere. If an app ever strips it, try the Hangul filler, or a plain dot if you do not mind something visible.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Keep line breaks',
    intent: 'edit',
    relevance: 20,
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'social/caption-formatter', values: { tidyHashtags: false } },
});
