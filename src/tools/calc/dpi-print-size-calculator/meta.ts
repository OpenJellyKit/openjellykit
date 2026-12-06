import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'dpi-print-size-calculator',
  category: 'calc',
  title: 'DPI and Print Size Calculator',
  description:
    'See how large an image prints at a given DPI, how many pixels a print needs, or how sharp a print of a chosen size will be.',
  intro:
    'Before ordering a print, it helps to know whether the photo has enough pixels. This tool works three ways: from pixels and DPI to the print size, from a print size and DPI to the pixels needed, or from pixels and a print size to the resolution the print will have.\n\nType the pixel size, or drop an image to have its width and height filled in (only the size is read, and the file stays on your device). A table shows the resolution the image would have on common photo and A-series paper sizes, with a plain verdict on how sharp each will look.',
  keywords: [
    'ppi',
    'print resolution',
    'how big can i print',
    'pixels to inches',
    'pixels to cm',
    'photo print size',
    '300 dpi',
    'megapixels for print',
    'poster size',
  ],
  related: [
    'image/image-dpi-changer',
    'calc/resolution-calculator',
    'calc/aspect-ratio-calculator',
    'image/image-resizer',
    'calc/length-converter',
  ],
  howItWorks: [
    'Print size is pixels divided by DPI, in inches; centimetres are inches × 2.54. Pixels needed are inches × DPI, rounded up so the print never falls short.',
    'A print’s resolution is checked across and down separately. The lower figure decides sharpness, and a warning appears when the proportions differ enough to crop or leave a border.',
    'In the paper size table each size is turned to match the image, and the whole image is fitted inside it.',
    'Verdicts: 300 DPI or more is sharp up close, 200 is good at arm’s length, 150 is fine from a step back, and below that suits posters seen from a distance.',
  ],
  faq: [
    {
      q: 'Does changing the DPI change my image?',
      a: 'No. DPI is only an instruction for how large to print. The pixels stay the same; a higher DPI just makes the same pixels print smaller and sharper.',
    },
    {
      q: 'Is 300 DPI always needed?',
      a: 'No. 300 DPI suits prints held in the hand. Larger prints are seen from further away, so posters and canvases look fine at 150 DPI or less.',
    },
    {
      q: 'What happens to an image I drop here?',
      a: 'Your browser decodes it only to read its width and height, then fills them into the form. Nothing is uploaded. Images up to 100 MB are accepted, including HEIC photos in every browser (TIFF opens in Safari only).',
    },
    {
      q: 'Why does the A4 row not match the usual 2480 × 3508 figure exactly?',
      a: 'A4 is 210 × 297 mm, which is 8.27 × 11.69 inches. At 300 DPI that needs 2480.3 × 3507.9 pixels; the pixels needed mode rounds up to 2481 × 3508 so the print never falls short of 300 DPI.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Check print size',
    intent: 'inspect',
    relevance: 20,
  },
  limits: { maxInputBytes: 100 * 1024 * 1024, warnBytes: 30 * 1024 * 1024 },
});
