import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'text-repeater',
  category: 'text',
  title: 'Text Repeater',
  description:
    'Repeat a word, a line or a whole block of text up to 100,000 times, on new lines or joined with a separator.',
  intro:
    'Type something once and get it back as many times as you need: a line repeated a hundred times for a test file, a placeholder that fills a field to its character limit, a row of emoji for a message, or a block of text copied enough times to try out a layout.\n\nChoose what goes between the copies: a new line, a space, a comma, nothing at all or any separator you type. The result shows how many characters it holds, and it is ready to copy or download.',
  keywords: [
    'repeat text',
    'duplicate text',
    'copy text multiple times',
    'string multiplier',
    'repeat word',
    'repeat emoji',
    'fill text',
    'test data',
  ],
  related: [
    'text/lorem-ipsum-generator',
    'text/character-counter',
    'text/add-prefix-suffix',
    'text/join-split-lines',
    'text/line-numbers',
  ],
  howItWorks: [
    'Your text is copied the number of times you choose, with the separator placed between copies and not after the last one.',
    'In a custom separator, \\t means a tab, \\n a line break and \\\\ a backslash. Everything else, spaces included, is used as typed.',
    'The size of the result is worked out before it is built. If it would pass 10 MB the tool says so instead of freezing the page.',
  ],
  faq: [
    {
      q: 'How many times can I repeat something?',
      a: 'Up to 100,000 times, as long as the result stays under 10 MB of text. A short word easily reaches 100,000 copies; a long paragraph reaches the size limit sooner, and the tool tells you when it does.',
    },
    {
      q: 'Is there a separator after the last copy?',
      a: 'No. The separator only goes between copies, so ten copies on new lines make ten lines with no blank line at the end.',
    },
    {
      q: 'How are the characters counted?',
      a: 'As a reader counts them: an emoji, a flag or an accented letter is one character, even when it is stored as several code units.',
    },
  ],
  limits: { maxTextBytes: 1024 * 1024 },
});
