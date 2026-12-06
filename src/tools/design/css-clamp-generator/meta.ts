import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'css-clamp-generator',
  category: 'design',
  title: 'CSS Clamp Generator',
  description:
    'Turn a small and a large size into a CSS clamp() value that scales smoothly between two viewport widths.',
  intro:
    'Give the size you want on a narrow screen, the size you want on a wide one, and the two viewport widths where each should apply. This tool works out the straight line between them and writes it as a clamp(): the smaller size as the floor, a rem-plus-vw preferred value, and the larger size as the ceiling.\n\nIt works for any length, not only type: padding, gaps, margins and widths. A table shows the exact size at common device widths, and a preview draws it at the two widths you chose and halfway between.',
  keywords: [
    'fluid typography',
    'fluid spacing',
    'responsive css',
    'vw',
    'viewport width',
    'min max',
    'linear interpolation',
    'fluid size',
    'rem',
  ],
  related: [
    'design/responsive-font-calculator',
    'design/type-scale-generator',
    'design/viewport-unit-calculator',
    'design/px-rem-em-converter',
    'design/spacing-scale-generator',
  ],
  howItWorks: [
    'The slope is the change in size divided by the change in viewport width. One hundredth of the viewport width is 1vw, so the slope times 100 is the vw part of the preferred value.',
    'The constant part is the size the line would give at a zero-width viewport. It is written in rem (or px), and as a subtraction when it is negative.',
    'The smaller of the two sizes becomes the first argument of clamp() and the larger the last, so the value also works when it shrinks as the screen widens.',
    'Numbers are rounded to four decimal places, which is far below one pixel at any realistic width.',
  ],
  faq: [
    {
      q: 'Why is the preferred value a rem plus a vw?',
      a: 'A vw value alone would be fixed to the screen and ignore a reader’s font size setting. Adding a rem part keeps some of the size tied to the root font size, and it is what makes the line pass through both of your sizes.',
    },
    {
      q: 'Does a fluid font size cause accessibility problems?',
      a: 'It can. Browser zoom enlarges rem but not vw, so text made mostly of vw grows less when someone zooms. Keeping the large size within about 2.5 times the small one lets text still reach 200%. The tool warns you when a font size goes past that.',
    },
    {
      q: 'Which browsers support clamp()?',
      a: 'All current versions of Chrome, Edge, Firefox and Safari, and every browser released since 2020. Very old browsers ignore the whole declaration, so put a plain fallback value before it if you still support them.',
    },
    {
      q: 'What root font size should I use?',
      a: 'Use the size your stylesheet sets on the html element. If you do not set one, browsers use 16px, which is the default here.',
    },
  ],
});
