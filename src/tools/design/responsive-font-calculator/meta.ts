import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'responsive-font-calculator',
  category: 'design',
  title: 'Responsive Font Size Calculator',
  description:
    'Work out a font-size that grows with the screen, written as clamp(), and see the text at several widths.',
  intro:
    'Set the font size you want on a phone and on a wide desktop screen, and this calculator gives you one font-size declaration that moves smoothly between the two. Below the narrow width the text stays at its small size; above the wide width it stops growing.\n\nThe sample sentence is drawn at the exact size it would have at your narrow width, halfway, and your wide width, and a table lists the size at common device widths. If the text would grow so much that browser zoom can no longer double it, you are warned.',
  keywords: [
    'fluid font size',
    'fluid type',
    'font size clamp',
    'scaling text',
    'viewport font size',
    'mobile font size',
    'vw font',
    'typography',
  ],
  faq: [
    {
      q: 'What sizes should I start from?',
      a: 'Body text is usually 16px to 18px on phones and 18px to 20px on large screens. Headings can grow more: a level one heading might go from 28px to 48px. Keep the growth modest for long text, which is read at every width.',
    },
    {
      q: 'Will this text still respect the reader’s font settings?',
      a: 'Partly. The rem parts of the value follow the reader’s default font size and browser zoom; the vw part follows only the window width. That is why the calculator warns when the large size is more than 2.5 times the small one.',
    },
    {
      q: 'Can I use the same value for line-height?',
      a: 'Yes, but a unitless line-height such as 1.5 already scales with the font size, which is usually what you want. Switch the property to line-height only when you need it in absolute units.',
    },
  ],
  preset: {
    of: 'design/css-clamp-generator',
    values: { property: 'font-size', small: 16, large: 20 },
  },
});
