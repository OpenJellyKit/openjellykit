import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'word-wrap',
  category: 'text',
  title: 'Word Wrap',
  description:
    'Hard-wrap text at a column width of your choice, keeping indentation, or join wrapped lines back into paragraphs.',
  intro:
    'Put real line breaks into a text so that no line runs past a chosen width: 72 columns for a commit message or plain-text email, 80 for a terminal, or whatever a form or a printer expects. Lines break at spaces, an indented paragraph stays indented on every line, and a word too long for the line (a web address, say) is left whole unless you ask for it to be split.\n\nUnwrap does the reverse: it joins the lines of each paragraph back into one, so text copied from an email or a PDF reflows again. Blank lines between paragraphs and the lines of a bulleted or numbered list stay where they are.',
  keywords: [
    'hard wrap',
    'line length',
    'column width',
    'wrap at 80',
    'reflow text',
    'unwrap lines',
    'remove line breaks',
    'fold text',
    'fmt',
  ],
  related: [
    'text/join-split-lines',
    'text/remove-extra-spaces',
    'text/trim-whitespace',
    'text/character-counter',
    'text/text-cleaner',
    'text/line-counter',
  ],
  howItWorks: [
    'Each line is measured in visible characters, so an accented letter or an emoji counts as one column. A tab counts as four.',
    'A line longer than the width breaks at the last space that fits. The spaces at a break are dropped; spacing between words that stay together is kept, and so are lines that already fit.',
    'With indentation kept, every new line gets the same leading spaces or tabs as the line it came from, unless that indent alone would fill the line.',
    'Unwrap joins each run of non-blank lines with a single space, or with no space between Chinese or Japanese characters. A line that starts with a bullet or a number such as "1." begins a new line.',
  ],
  faq: [
    {
      q: 'Why is one of my lines still longer than the width?',
      a: 'It holds a single word, often a web address, that is longer than the line on its own. It is kept whole so that it still works when copied, and the tool tells you how many lines that applies to. Turn on breaking long words to cut it into pieces.',
    },
    {
      q: 'Does wrapping change the line breaks I already have?',
      a: 'No. Existing line breaks, blank lines and the style of line ending (Windows or Unix) are kept. Wrapping only adds breaks inside lines that are too long.',
    },
    {
      q: 'What width should I use?',
      a: 'Git commit message bodies and plain-text email are usually wrapped at 72 columns; many style guides for code comments use 80. Any width from 1 to 1,000 columns works.',
    },
    {
      q: 'Will unwrapping merge my bulleted list into one line?',
      a: 'No. A line that starts with -, *, +, • or a number followed by a full stop or bracket starts a new line, so list items stay separate while their own wrapped lines are joined.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/markdown'],
    maxFiles: 1,
    action: 'Wrap lines',
    intent: 'edit',
    relevance: 15,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
