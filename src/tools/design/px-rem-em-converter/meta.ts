import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'px-rem-em-converter',
  category: 'design',
  title: 'PX to REM and EM Converter',
  description:
    'Convert pixels to rem and em and back for any root and parent font size, one value at a time or a whole pasted list in a table.',
  intro:
    'Type a size in px, rem or em and see it in the other two units at once. Set the root font size (what 1rem is) and the parent font size (what 1em is) if your stylesheet changes them from the usual 16px.\n\nPaste a list of values to convert them all in a table, for example every spacing value in a design file. A value can carry its own unit, so a list may mix 24, 1.5rem and 12px.',
  keywords: [
    'pixels to rem',
    'rem to px',
    'em to px',
    'px to em',
    'root font size',
    'css units',
    'font size',
    'bulk convert',
  ],
  related: [
    'design/viewport-unit-calculator',
    'design/css-clamp-generator',
    'design/type-scale-generator',
    'design/spacing-scale-generator',
    'design/grid-snap-calculator',
  ],
  howItWorks: [
    'Every value is first turned into pixels: rem times the root font size, or em times the parent font size.',
    'The pixel value is then divided by the root size for rem and by the parent size for em.',
    'Results are rounded to four decimal places, and a list can hold up to 500 values.',
  ],
  faq: [
    {
      q: 'What is the difference between rem and em?',
      a: 'A rem is the font size of the root (html) element, so it is the same everywhere on the page. An em is the font size of the current context, so it compounds when elements are nested.',
    },
    {
      q: 'Why does everyone assume 16px?',
      a: 'Every major browser sets the default font size to 16px. Readers can change that default, which is the point of rem: sizes in rem follow their choice, while px stay fixed.',
    },
    {
      q: 'Which size should I put as the parent font size?',
      a: 'For font-size, the parent element’s font size. For anything else, such as padding or margin, em refers to the element’s own font size, so enter that instead.',
    },
  ],
});
