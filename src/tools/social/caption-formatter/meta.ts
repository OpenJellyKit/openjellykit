import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'caption-formatter',
  category: 'social',
  title: 'Instagram Caption Formatter',
  description:
    'Keep the empty lines in an Instagram caption and tidy the hashtags at the end into one clean, repeat-free line.',
  intro:
    'Instagram has a habit of swallowing the empty lines that make a long caption readable, especially when a line ends in a stray space. This tool fills each empty line with a character that looks blank, so your paragraphs arrive the way you wrote them.\n\nIt also gathers the hashtags at the end of the caption onto a single line, removes repeats whatever their capitals, and puts the gap you choose between the caption and the tags. It warns you when a caption has more than 30 hashtags or runs past 2,200 characters.',
  keywords: [
    'instagram line breaks',
    'instagram spacing',
    'blank line instagram',
    'invisible character',
    'paragraph spacing',
    'hashtag cleanup',
    'duplicate hashtags',
    'braille blank',
    'caption spacer',
    'ig caption',
  ],
  related: [
    'social/line-break-formatter',
    'social/hashtag-formatter',
    'social/social-character-counter',
    'social/thread-splitter',
    'social/fancy-text-generator',
  ],
  howItWorks: [
    'Spaces and tabs at the ends of lines are removed, as are empty lines at the very start and end of the caption.',
    'Each remaining empty line is filled with the character you choose. The Braille blank (U+2800) shows as empty space but is not treated as whitespace, so apps keep the line.',
    'Lines at the end made only of hashtags are joined into one line. A repeat of a tag already used, in any mix of capitals, is dropped; hashtags inside your sentences are left where they are.',
    'Everything happens in your browser. The caption is never uploaded.',
  ],
  faq: [
    {
      q: 'Why does Instagram remove my empty lines?',
      a: 'Its caption field treats a line with nothing on it, or only spaces, as something to clean up, and often joins the paragraphs around it. A line holding a visible-but-blank character is not empty, so it stays.',
    },
    {
      q: 'Will people see the filler character?',
      a: 'The Braille blank and the Hangul filler render as empty space in almost every app and font. Screen readers usually skip them, though some read the Braille blank as "blank". If you would rather have something visible, choose the dot.',
    },
    {
      q: 'Is this guaranteed to keep working?',
      a: 'No tool can promise that, because Instagram changes its app without notice. These characters are the ones that have kept working the longest, and you can switch between them if one stops.',
    },
    {
      q: 'Can I run it again on a caption I already formatted?',
      a: 'Yes. Lines holding only a filler, or only a dot, count as empty, so running the tool again gives the same result, or switches the filler if you pick another.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Format a caption',
    intent: 'edit',
    relevance: 20,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 1024 * 1024 },
});
