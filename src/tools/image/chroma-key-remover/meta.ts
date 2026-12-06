import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'chroma-key-remover',
  category: 'image',
  title: 'Chroma Key Remover',
  description:
    'Remove a green or blue screen from photos, with tolerance, soft edges and spill suppression, and save a transparent PNG.',
  intro:
    'Shot a portrait, a product or a frame grab in front of a green or blue screen? This tool removes the screen and leaves the subject on a transparent background, ready to place over anything. Pick green, blue or any other screen colour, then tune how much is removed.\n\nIt compares colour, not brightness, so screen areas that are a little darker or lighter than the rest are still caught while greys, whites and skin tones are kept. Spill suppression takes the green or blue tint out of hair and edges that reflected the screen. It works on still images; for video, export a frame first.',
  keywords: [
    'green screen',
    'blue screen',
    'greenscreen remover',
    'transparent png',
    'keying',
    'cut out',
    'despill',
    'background removal',
    'compositing',
  ],
  related: [
    'image/remove-solid-background',
    'image/remove-white-background',
    'image/image-converter',
    'image/image-resizer',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Each image is decoded by your browser the right way up; for an animated file only the first frame is used.',
    'Every pixel’s colour is converted to its chroma, the colour part of YCbCr (ITU-R BT.601), and its distance from the screen colour’s chroma is measured. Brightness is left out.',
    'Pixels within the tolerance become transparent; those in the edge softness band beyond it become partly transparent, in proportion to the distance.',
    'In every pixel that stays, spill suppression pulls the screen’s channel (green or blue) down towards the average of the other two. The work runs in a background thread and is saved as PNG.',
  ],
  faq: [
    {
      q: 'What colour is the green or blue preset?',
      a: 'Green is #00b140 and blue is #0047bb, close to the paints sold for chroma-key screens. If your screen is lit unevenly or is a different shade, choose Other colour and pick it from a well-lit part of the background.',
    },
    {
      q: 'Part of my subject vanished. What happened?',
      a: 'Anything close in colour to the screen goes with it, such as green clothing in front of a green screen. Lower the tolerance, or shoot on the other screen colour.',
    },
    {
      q: 'Why do the edges still look green?',
      a: 'Light bounced off the screen tints hair and edges. Raise spill suppression to neutralise it; at 100 % the screen channel is never brighter than the average of the other two.',
    },
    {
      q: 'Can it key a video?',
      a: 'No, only still images. Export the frames you need as images first. Pictures up to 40 megapixels and files up to 100 MB are taken; iPhones and iPads stop at about 16 megapixels.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Remove green screen',
    intent: 'edit',
    relevance: 20,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, maxFiles: 100, warnBytes: 30 * 1024 * 1024 },
});
