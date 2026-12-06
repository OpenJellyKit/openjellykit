import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'resolution-calculator',
  category: 'calc',
  title: 'Screen Resolution and PPI Calculator',
  description:
    'Enter a screen’s pixel width, height and diagonal size to get its pixel density, megapixels, aspect ratio and physical size.',
  intro:
    'Comparing monitors, phones or TVs is easier with numbers than with marketing names. Type a resolution such as 3840 × 2160 and the diagonal size, in inches or centimetres, and this tool gives the pixel density in PPI, the total pixel count in megapixels and the aspect ratio in lowest terms, with the common name it matches or comes close to.\n\nIt also shows the pixel pitch, the width and height of the visible area, and roughly how far away you need to sit before single pixels blend together for typical eyesight.',
  keywords: [
    'ppi',
    'pixel density',
    'megapixels',
    'monitor size',
    'pixels per inch',
    'dot pitch',
    'display',
    '4k',
    'retina distance',
  ],
  related: [
    'calc/aspect-ratio-calculator',
    'calc/dpi-print-size-calculator',
    'calc/length-converter',
    'calc/unit-converter',
  ],
  howItWorks: [
    'Pixel density is the length of the diagonal in pixels (the square root of width² + height²) divided by the diagonal size in inches. A size in centimetres is divided by 2.54 first.',
    'Megapixels are width × height divided by one million. The aspect ratio is width and height divided by their greatest common divisor.',
    'The visible width and height split the diagonal in the same proportion as the pixel counts, which holds for screens with square pixels.',
    'The blending distance is where one pixel covers one arcminute of view, the detail typical 20/20 eyesight can resolve: about 3438 ÷ PPI inches.',
  ],
  faq: [
    {
      q: 'What is the difference between PPI and DPI?',
      a: 'PPI counts the pixels a screen shows per inch. DPI strictly counts the ink dots a printer lays down, though people often use it for pixels per inch in print too. For sizing prints, use the DPI print size calculator.',
    },
    {
      q: 'Why does my result differ slightly from the specification sheet?',
      a: 'Manufacturers round the diagonal, so a "27-inch" panel may measure 27.0 or 26.9 inches of visible picture. Enter the exact figure from the specification for an exact density.',
    },
    {
      q: 'Is the blending distance exact?',
      a: 'No. It uses the usual one-arcminute figure for 20/20 eyesight. Sharper eyes, contrast and the content shown all shift it, so treat it as a guide.',
    },
    {
      q: 'What sizes can I enter?',
      a: 'Whole pixel counts up to 1,000,000 on each side and any diagonal greater than zero. The calculation runs in your browser and nothing is sent anywhere.',
    },
  ],
});
