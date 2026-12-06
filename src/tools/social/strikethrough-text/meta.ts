import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'strikethrough-text',
  category: 'social',
  title: 'Strikethrough Text',
  description:
    'Cross out, underline, double underline, slash or overline text with combining marks that survive copy and paste.',
  intro:
    'Show an old price, a joke correction or a finished to-do in a place that has no strikethrough button. This tool adds a Unicode combining mark after every character, which the device draws through, under or over the character before it.\n\nFive marks are shown: a line through, a single and a double underline, a slash and an overline. Spaces are marked too, so the line runs across the gap between words; line breaks are left alone. How even the line looks depends on the font of the app that shows it.',
  keywords: [
    'strike through',
    'crossed out text',
    'line through text',
    'underline text',
    'cross out words',
    'combining characters',
    'overline',
    'slashed text',
  ],
  faq: [
    {
      q: 'Why does the line look broken in some apps?',
      a: 'Each character carries its own short stroke, and the font decides where each stroke starts and stops. Monospaced fonts give a continuous line; others can leave small gaps.',
    },
    {
      q: 'Does it make the text longer?',
      a: 'Yes. Every character gains one invisible mark, so the text counts as about twice as long against a character limit, such as the 280 characters of a post on X.',
    },
    {
      q: 'Can I remove the line again later?',
      a: 'Yes. Paste the text into the fancy to plain text converter, which removes these marks and leaves the letters.',
    },
  ],
  preset: { of: 'social/fancy-text-generator', values: { group: 'lines' } },
});
