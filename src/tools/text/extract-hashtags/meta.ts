import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'extract-hashtags',
  category: 'text',
  title: 'Extract Hashtags',
  description:
    'Pull every #hashtag out of posts or captions in any script and see how often each one was used, sorted and ready to copy or download.',
  intro:
    'Paste a batch of posts, captions or comments and get back each hashtag once, with the number of times it appears. Sort the list by how often a tag is used, by where it first appears or alphabetically, and copy it or download it as a text file.\n\nTags are recognised in any script, so #東京, #café and #москва count as tags just like #travel. #Travel and #travel are counted together unless you ask for case to be kept apart.',
  keywords: [
    'hashtag counter',
    'find hashtags',
    'instagram tags',
    'tag list',
    'caption tags',
    'social media tags',
  ],
  related: [
    'text/extract-mentions',
    'text/extract-urls',
    'text/extract-emails',
    'text/word-counter',
    'text/extract-numbers',
  ],
  howItWorks: [
    'A hashtag is a # (or the full-width ＃) followed by letters, digits or underscores, in any language. It ends at the first space, punctuation mark or emoji.',
    'A # inside a word (C#, page#top), in an HTML entity or in a web address is ignored, and so is a tag made only of digits, such as #1 or #2024.',
    'Each tag is counted under one spelling: the first one seen. With "Ignore case" on, capital letters and the way an accent is encoded do not make a tag different.',
    'With counts shown, each line is the tag, a tab and the count, so the list pastes into a spreadsheet as two columns.',
  ],
  faq: [
    {
      q: 'Why is #2024 not in the list?',
      a: 'Social networks do not treat a number on its own as a hashtag, so neither does this tool. A tag that mixes digits and letters, such as #2024goals or #web3, is kept.',
    },
    {
      q: 'Does it read hashtags in Japanese, Arabic or Hindi?',
      a: 'Yes. Letters and combining marks from every script count, so tags such as #旅行, #مرحبا and #हिन्दी are found and counted like any other.',
    },
    {
      q: 'How much text can it handle?',
      a: 'Up to 5 MB of text at a time, which is tens of thousands of posts. The text stays in your browser and is never uploaded.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'List hashtags',
    intent: 'extract',
    relevance: 15,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
  preset: { of: 'text/extract-emails', values: { find: 'hashtags' } },
});
