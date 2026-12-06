import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'ascii-art-banner',
  category: 'text',
  title: 'ASCII Art Banner Generator',
  description:
    'Turn a word or a short line into a big text banner in one of twelve credited FIGlet fonts, ready to paste into code comments, a README or a terminal.',
  intro:
    'Type a word, a name or a short heading and see it redrawn as large letters made of characters, the kind of banner that sits at the top of a source file, a README or a terminal greeting. Pick a font, choose how tightly the letters fit together, wrap long lines at a column you choose and align them left, centered or right.\n\nThe result can be wrapped in comment marks for code (//, #, /* */ or <!-- -->), then copied or saved as a text file. The first font, Letter, draws English letters, digits and punctuation with plain ASCII characters only; the others draw with Unicode block, line or braille characters, which look best in a monospace font. Characters a font has no letter for are listed rather than dropped without a word.',
  keywords: [
    'figlet',
    'text banner',
    'big letters',
    'block letters',
    'text art',
    'terminal banner',
    'code comment header',
    'readme header',
    'large text',
    'toilet font',
  ],
  related: [
    'text/text-repeater',
    'text/case-converter',
    'text/whitespace-visualizer',
    'text/morse-code-translator',
    'text/word-cloud-generator',
  ],
  howItWorks: [
    'Each font is a FIGlet font file: a drawing of every character, several lines high. The tool joins the drawings of your letters side by side, in your browser.',
    'Letter spacing follows the FIGlet rules: full width keeps every letter whole, touching moves them together until they meet, and squeezed or overlapping lets neighbouring letters share an edge.',
    'Spaces at the ends of lines are trimmed, and with wrapping on, a line that would be wider than the chosen number of columns continues below, broken between words where it can be.',
    'Every font offered says in its own file that it may be passed on, under the MIT License or the WTFPL. Its author and terms are shown next to it.',
  ],
  faq: [
    {
      q: 'Why did some of my characters disappear?',
      a: 'A font only has drawings for the characters its author made, usually the English alphabet, digits and common punctuation, sometimes a few accented letters. Anything else is left out, and the tool lists exactly which characters were left out so you can rephrase or pick another font.',
    },
    {
      q: 'Is it really ASCII?',
      a: 'Only with the Letter font, and only for English letters, digits and punctuation: its few other characters, such as Ä or ß, are drawn with non-ASCII characters, so a banner that uses them is not plain ASCII. The others are drawn with Unicode block, line or braille characters, which work in most terminals, editors and monospace fonts, but may look broken in a proportional font or an old system.',
    },
    {
      q: 'How long can the text be?',
      a: 'Up to 500 characters on up to 20 lines. A banner is meant for a heading; longer text becomes hard to read at this size.',
    },
    {
      q: 'Can I use the banner in my project?',
      a: 'The fonts offered here were chosen because their authors allow them to be passed on, under the MIT License or the WTFPL. The banner you make is your own text drawn with them.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Make a banner',
    intent: 'create',
    relevance: 20,
    text: ['prose'],
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 2048 },
});
