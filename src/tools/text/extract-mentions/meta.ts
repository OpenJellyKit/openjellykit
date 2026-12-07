import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'extract-mentions',
  category: 'text',
  title: 'Extract Mentions',
  description:
    'Collect every @handle from posts, replies or chat logs, count how often each was mentioned, and skip e-mail addresses.',
  intro:
    'Paste a thread, a set of replies or an exported chat and get each @handle once, with how many times it was mentioned. Use it to see who a campaign tagged, who keeps coming up in a discussion, or to build a list of accounts to thank.\n\nE-mail addresses are left out, a full stop at the end of a sentence is not taken as part of a handle, and fediverse addresses such as @name@server.social are kept whole.',
  keywords: [
    'at mentions',
    'handle extractor',
    'username list',
    'tagged accounts',
    'twitter handles',
    'mastodon handles',
  ],
  related: [
    'text/extract-hashtags',
    'text/extract-emails',
    'text/extract-urls',
    'text/word-counter',
    'text/extract-phone-numbers',
  ],
  howItWorks: [
    'A mention is an @ followed by letters, digits or underscores in any script. Dots and hyphens are allowed inside a handle but not at its end.',
    'An @ that follows a letter, digit, dot or plus sign belongs to an e-mail address, so it is skipped.',
    'An address of the form @name@server.example is kept as one handle, server included.',
    'Each handle is counted under the first spelling seen. With counts shown, a tab separates the handle from its count, ready to paste into a spreadsheet.',
  ],
  faq: [
    {
      q: 'Does it check that the accounts exist?',
      a: 'No. It reads the text you paste and nothing else, so it cannot tell whether a handle belongs to a real account, and it makes no requests to any network.',
    },
    {
      q: 'Why does @jane.doe. lose its last dot?',
      a: 'A dot at the end is almost always the end of a sentence, and no major network allows a handle to end with one, so it is left out of the handle.',
    },
    {
      q: 'How much text can it take?',
      a: 'Up to 5 MB of text at a time. Everything stays in your browser.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'List @handles',
    intent: 'extract',
    relevance: 15,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
  preset: { of: 'text/extract-emails', values: { find: 'mentions' } },
});
