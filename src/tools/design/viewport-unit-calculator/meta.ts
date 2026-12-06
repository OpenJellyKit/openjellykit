import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'viewport-unit-calculator',
  category: 'design',
  title: 'Viewport Unit Calculator',
  description:
    'Convert vw, vh, vmin and vmax to pixels for a viewport size you choose, or pixels back to viewport units.',
  intro:
    'Viewport units are percentages of the browser window: 1vw is a hundredth of its width and 1vh a hundredth of its height. This calculator turns a value in any of the four units into pixels for a window size you set, and shows the same value in the other units side by side.\n\nSwitch the direction to find what a pixel size from a mock-up is in vw, vh, vmin and vmax. Buttons fill in common phone, tablet, laptop and desktop sizes.',
  keywords: [
    'vw to px',
    'vh to px',
    'px to vw',
    'px to vh',
    'vmin',
    'vmax',
    'viewport width',
    'viewport height',
    'css units',
  ],
  related: [
    'design/css-clamp-generator',
    'design/px-rem-em-converter',
    'design/responsive-font-calculator',
    'design/grid-snap-calculator',
  ],
  howItWorks: [
    'One viewport unit is one percent of a side of the window: the width for vw, the height for vh, the shorter side for vmin and the longer side for vmax.',
    'To get pixels the value is multiplied by that one percent; to get viewport units a pixel size is divided by it.',
    'Results are rounded to four decimal places in text and two in the pixel column.',
  ],
  faq: [
    {
      q: 'Why is 100vh taller than the screen on my phone?',
      a: 'Mobile browsers treat vh as the height with the address bar hidden. When the bar shows, part of a 100vh element is under it. The newer svh and dvh units use the smallest and the current height instead.',
    },
    {
      q: 'Why does 100vw make my page scroll sideways?',
      a: 'On desktop browsers with visible scrollbars, vw includes the width of the vertical scrollbar, so 100vw is slightly wider than the space the page has. Use 100% for full-width blocks instead.',
    },
    {
      q: 'Which viewport size should I enter?',
      a: 'The CSS size of the window, not the screen resolution. A phone with a 1170-pixel-wide screen usually has a viewport about 390px wide, because each CSS pixel covers several physical ones.',
    },
  ],
});
