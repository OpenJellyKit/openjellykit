import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'bold-text-generator',
  category: 'social',
  title: 'Bold Text Generator',
  description:
    'Write bold letters and digits for places that have no bold button, such as Instagram bios and LinkedIn posts.',
  intro:
    'Most social apps give you no way to make a word bold. This tool writes your text in Unicode bold characters instead, so the emphasis survives a paste into a bio, a LinkedIn headline, a comment or a display name.\n\nYou get six bold looks side by side: serif, sans, bold italic in both, bold script and bold gothic. Serif and sans bold include digits too. Use bold for a word or a heading, not a whole post, because screen readers may spell these characters out.',
  keywords: [
    'bold font',
    'linkedin bold',
    'instagram bold',
    'bold letters',
    'make text bold',
    'thick text',
    'unicode bold',
    'bold copy paste',
  ],
  faq: [
    {
      q: 'How can text be bold in an app that has no formatting?',
      a: 'Unicode contains a complete alphabet of bold letters and digits, made for mathematics. Because they are separate characters rather than formatting, they stay bold wherever the text is pasted.',
    },
    {
      q: 'Will bold text in a LinkedIn post hurt its reach?',
      a: 'Nothing suggests platforms penalise it, but their search does not always match bold letters to ordinary words. Keep keywords and names you want found in plain text.',
    },
    {
      q: 'Which bold style should I pick?',
      a: 'Bold sans looks closest to the bold of most apps, so it blends in best. Bold serif reads as more formal; the script and gothic versions are for decoration.',
    },
  ],
  preset: { of: 'social/fancy-text-generator', values: { group: 'bold' } },
});
