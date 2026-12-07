import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'add-text-to-image',
  category: 'image',
  title: 'Add Text to Image',
  description:
    'Write text on a photo with your choice of font, size, color, outline, shadow and placement, or set it in a bar above or below.',
  intro:
    'Type a line or a short paragraph and see it on your picture at once. Choose a font from the ones your device already has, set the size as a share of the image width, pick a color, add an outline or a soft shadow so it reads on a busy background, and fade it with the opacity slider.\n\nPlace the text with the Across and Down sliders, which keep it inside a margin you choose, or switch the layout to a solid bar above or below the picture so nothing is covered. Long text wraps to fit, and your own line breaks are kept. Save the result as PNG, JPEG or WebP at the full size of the original.',
  keywords: [
    'write on photo',
    'text overlay',
    'label picture',
    'type on image',
    'caption',
    'title on photo',
    'quote image',
    'text outline',
    'text shadow',
    'annotate',
  ],
  related: [
    'image/add-caption-to-image',
    'image/screenshot-studio',
    'image/meme-generator',
    'image/image-watermark',
    'image/image-border-frame',
    'image/image-resizer',
    'image/image-effects',
  ],
  howItWorks: [
    'Your picture is decoded by your browser and drawn on a canvas the same size as the original; nothing is uploaded.',
    'The text is wrapped to the space available, measured with the font you chose, and drawn over the picture or in a bar added above or below it.',
    'The outline is drawn outside the letters, so thin strokes stay readable, and the shadow falls once beneath it.',
    'Downloading encodes the canvas as PNG, JPEG or WebP. PNG keeps every pixel exactly; JPEG and WebP make smaller files.',
  ],
  faq: [
    {
      q: 'Can I drag the text to where I want it?',
      a: 'Not yet. Use the Across and Down sliders: 0 puts the text against the left or top margin, 100 against the right or bottom, and 50 in the middle. Text that fits inside the margin stays inside it; text taller or wider than the picture runs past its edges, so lower the size or shorten it.',
    },
    {
      q: 'Which fonts can I use?',
      a: 'Five families taken from the fonts already on your device: sans serif, serif, monospace, a condensed bold display face and a handwriting style. Nothing is downloaded, so the exact letters depend on your system.',
    },
    {
      q: 'Will the text look as sharp as the photo?',
      a: 'Yes. It is drawn at the full resolution of your picture, not at the size of the preview, so it stays crisp when you zoom in or print.',
    },
    {
      q: 'How large a picture can I use?',
      a: 'Files up to 100 MB. The result is limited by what your browser can draw: about 100 megapixels on a computer and about 16.7 megapixels on an iPhone or iPad. The tool says so instead of saving a blank image.',
    },
    {
      q: 'Does my text or photo leave my device?',
      a: 'No. Everything is drawn in this tab. The text is not even kept in the page address, so a copied link does not carry it.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Add text',
    intent: 'edit',
    relevance: 45,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, warnBytes: 30 * 1024 * 1024 },
});
