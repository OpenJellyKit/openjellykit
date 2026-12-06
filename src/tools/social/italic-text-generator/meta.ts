import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'italic-text-generator',
  category: 'social',
  title: 'Italic Text Generator',
  description:
    'Slant your words with Unicode italic letters, serif or sans serif, to paste into bios, captions and comments.',
  intro:
    'Italics are the usual way to mark a title, a foreign word or a quiet aside, but captions and bios rarely allow them. Type here and your text comes back in Unicode italic letters that keep their slant after pasting.\n\nFour versions are shown: italic serif, italic sans and the bold italic of each. Unicode has no italic digits, so numbers stay upright and the tool tells you when that happens. The serif italic small h is a separate character Unicode encoded earlier, so it may look slightly different in some fonts.',
  keywords: [
    'italics',
    'slanted text',
    'cursive italic',
    'oblique letters',
    'italic font copy paste',
    'emphasis text',
    'instagram italic',
    'twitter italic',
  ],
  faq: [
    {
      q: 'Why are my numbers not italic?',
      a: 'Unicode defines italic letters but no italic digits, so digits are left as you typed them. Bold digits exist, if you need numbers to stand out.',
    },
    {
      q: 'Should I use serif or sans italic?',
      a: 'Sans italic matches the interface fonts of most apps and looks like normal emphasis. Serif italic has a bookish, handwritten feel that stands out more.',
    },
    {
      q: 'Can people search for words I write in italics?',
      a: 'Often not. Search boxes usually treat these characters as different from ordinary letters, so leave words you want found in plain text.',
    },
  ],
  preset: { of: 'social/fancy-text-generator', values: { group: 'italic' } },
});
