import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'meme-generator',
  category: 'image',
  title: 'Meme Generator',
  description:
    'Turn any picture into a meme with bold outlined top and bottom text that sizes itself to fit, plus an optional middle line.',
  intro:
    'Choose a picture of your own, type the top and bottom lines, and the text is set in heavy capitals with a dark outline, as large as it can be while still fitting its box. Long lines wrap and shrink on their own, so you never have to nudge a font size.\n\nAdd a middle line if the joke needs one, switch off capitals, choose another font or text color, or change how much of the picture each line may take. No templates are bundled: the picture is always yours. Save as JPEG, PNG or WebP at the full size of the original.',
  keywords: [
    'meme maker',
    'caption meme',
    'impact font',
    'top text bottom text',
    'funny picture',
    'reaction image',
    'outlined text',
    'make a meme',
  ],
  related: [
    'image/add-text-to-image',
    'image/add-caption-to-image',
    'image/image-resizer',
    'image/image-compressor',
    'image/image-border-frame',
  ],
  howItWorks: [
    'Your picture is decoded by your browser and drawn at its full size on a canvas; nothing is uploaded.',
    'Each line of text gets a box the width of the picture, inside the margin, and as tall as the Box height you set.',
    'The text is tried at every size up to the largest you allow, wrapping between words, and the biggest size that fits the box is kept.',
    'The outline is drawn outside the letters and the fill on top, then the canvas is saved in the format you choose.',
  ],
  faq: [
    {
      q: 'Which font does it use?',
      a: 'The condensed bold face classic memes use, Impact, when your device has it, and a similar heavy sans serif when it does not. Four other families from your own system are in the Font menu.',
    },
    {
      q: 'Are there meme templates to pick from?',
      a: 'No. Popular templates are other people’s pictures, so none are included. Use a picture you have the right to use.',
    },
    {
      q: 'What if my text is very long?',
      a: 'It wraps and shrinks to fit its box, down to a minimum of 2% of the image width. Past that it is drawn at the minimum and may run beyond the box, so shorten it or raise the box height.',
    },
    {
      q: 'Can I move the text or add more boxes?',
      a: 'There are three fixed boxes: top, middle and bottom. For text placed anywhere on a picture, use the add text to image tool.',
    },
    {
      q: 'Is anything uploaded?',
      a: 'No. The picture and the captions stay in this tab, and the captions are not written into the page address.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Make a meme',
    intent: 'create',
    relevance: 30,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, warnBytes: 30 * 1024 * 1024 },
});
