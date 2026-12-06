import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'blank-character-copier',
  category: 'social',
  title: 'Blank Character Copier',
  description:
    'Copy invisible characters for an empty-looking name, a blank line in a caption or extra spacing, with notes on where each one tends to work.',
  intro:
    'Some apps refuse a name made of spaces and remove blank lines from a caption. Characters that look empty but are not ordinary spaces get around that: the Hangul filler for a name that appears blank, the braille blank for a line that is kept, an em space to indent a line.\n\nChoose a character, set how many copies you want and copy the result. Each one comes with its code point, whether text boxes treat it as whitespace (and so tend to trim it), how wide it is and the HTML and JavaScript forms for use in code. No app accepts all of them, and what each accepts changes, so the notes say what usually happens rather than promise it.',
  keywords: [
    'invisible character',
    'empty name',
    'blank name',
    'invisible text',
    'hangul filler',
    'braille blank',
    'zero width space',
    'empty character',
    'blank space copy',
    'invisible username',
    'blank line instagram',
  ],
  related: [
    'social/line-break-formatter',
    'social/caption-formatter',
    'social/social-character-counter',
    'social/fancy-text-generator',
  ],
  howItWorks: [
    'The character you choose is repeated as many times as you ask, up to 500, and is ready to copy as plain text.',
    'Whether a character counts as whitespace comes from the Unicode Character Database. Whitespace is what most forms trim from the start and end of a field, which is why a name made only of it is often refused.',
    'Characters that are not whitespace, such as the Hangul filler and the braille blank, survive that trimming, but a font without them may draw a small box instead of a gap.',
  ],
  faq: [
    {
      q: 'Which character should I use for an empty name?',
      a: 'Try the Hangul filler first, then the half-width Hangul filler or the braille blank. If the app still refuses the name, it has decided not to allow invisible names, and no character will get past that reliably.',
    },
    {
      q: 'Why does my caption still lose its blank lines?',
      a: 'Many apps join lines that hold only whitespace. Put one braille blank on each empty line instead: it is not whitespace, so the line is kept.',
    },
    {
      q: 'Why does it say one character but my counter says two?',
      a: 'Some counters, including many in code, count UTF-16 units. Every character here takes one unit, so the counts agree; if they differ, the text you pasted contains something else as well.',
    },
    {
      q: 'Is anything sent anywhere?',
      a: 'No. The characters are produced in your browser and copied to your clipboard. Nothing is uploaded or stored.',
    },
  ],
});
