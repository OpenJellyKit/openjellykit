import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'aspect-ratio-calculator',
  category: 'calc',
  title: 'Aspect Ratio Calculator',
  description:
    'Find the simplest ratio of any width and height, then resize one side and get the other side that keeps the shape.',
  intro:
    'Type a width and a height to see their ratio in lowest terms (1920 × 1080 is 16:9), the same ratio as a decimal, and whether it matches or comes close to a common format such as 4:3, 3:2, 16:10 or 21:9.\n\nThen give a new width or a new height and the tool works out the other side so the picture keeps its proportions. It shows the exact value, the size rounded to whole pixels and the nearest even size that video encoders expect. Sizes can be in pixels, centimetres or any other unit, and decimals up to six places are kept exact.',
  keywords: [
    '16:9',
    '4:3',
    'resize keeping proportions',
    'image dimensions',
    'video size',
    'width height ratio',
    'simplify ratio',
    'scale proportionally',
  ],
  related: [
    'calc/resolution-calculator',
    'calc/dpi-print-size-calculator',
    'calc/ratio-calculator',
    'calc/proportion-calculator',
    'image/image-resizer',
    'image/image-cropper',
  ],
  howItWorks: [
    'Both sides are turned into whole numbers (decimals are scaled up first) and divided by their greatest common divisor, which gives the ratio in lowest terms.',
    'The ratio is compared with common formats in either orientation. Within 1.5% the tool names the closest one and says how far off the size is.',
    'The new side is the given side multiplied by the original height over width (or the reverse), so no rounding happens until the final size is shown.',
  ],
  faq: [
    {
      q: 'Why does 1366 × 768 show 683:384 rather than 16:9?',
      a: 'Because that is its exact ratio. Many laptop screens are sold as 16:9 but are a few pixels off, so the tool gives the exact ratio and says it is close to 16:9, with the difference as a percentage.',
    },
    {
      q: 'What happens when the other side is not a whole number?',
      a: 'The new size is rounded to the nearest whole unit and the exact value is shown beside it, so you can choose. A nearest even size is shown as well, because many video encoders refuse odd widths or heights.',
    },
    {
      q: 'Can I use centimetres or inches instead of pixels?',
      a: 'Yes. The arithmetic does not depend on the unit. Decimal sizes up to six decimal places are reduced exactly, so 29.7 × 21 (A4 in centimetres) gives 99:70.',
    },
    {
      q: 'Is anything I type sent anywhere?',
      a: 'No. The calculation runs in your browser. The values are kept in the page address only so that a copied link reopens the same sizes.',
    },
  ],
});
