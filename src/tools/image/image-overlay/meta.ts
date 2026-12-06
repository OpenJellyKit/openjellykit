import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-overlay',
  category: 'image',
  title: 'Image Overlay with Blend Modes',
  description:
    'Lay one picture over another with position, size, rotation, opacity and blend modes such as multiply, screen and overlay.',
  intro:
    'Put a logo, a texture, a light leak or a second photo on top of a picture and blend the two. Place the top picture at one of nine positions and nudge it, set its width, turn it, fade it, and pick how its colors mix with the picture underneath: Multiply to darken, Screen to lighten, Overlay to add contrast, and the other blend modes your browser’s canvas offers, each explained in a sentence.\n\nThe result keeps the base picture’s size and is saved as PNG, JPEG or WebP.',
  keywords: [
    'blend images',
    'superimpose',
    'photo overlay',
    'multiply blend',
    'screen blend',
    'overlay blend',
    'double exposure',
    'texture overlay',
    'light leak',
    'layer pictures',
  ],
  related: [
    'image/image-combiner',
    'image/image-watermark',
    'image/add-background-to-image',
    'image/add-text-to-image',
    'image/image-compare',
    'image/polaroid-frame-maker',
  ],
  howItWorks: [
    'Both pictures are decoded by your browser, upright as the camera recorded them; nothing is uploaded.',
    'The top picture’s width is a share of the base picture’s width and its height follows its own proportions. The box that holds it once turned is placed at the position you choose, then moved by the offsets.',
    'The canvas draws it with the blend mode and opacity you pick, using the standard compositing arithmetic every current browser implements; the tests check Multiply, Screen and Overlay against known pixel values in each browser.',
    'The result keeps the base picture’s size and is encoded as PNG, JPEG or WebP.',
  ],
  faq: [
    {
      q: 'Which blend mode should I use?',
      a: 'Multiply for dark marks on a light top picture (white disappears), Screen for light effects on black (black disappears), Overlay to add texture while keeping the base’s light and shade. Normal with a lower opacity simply fades one picture over the other.',
    },
    {
      q: 'Can I drag the top picture into place?',
      a: 'Not yet. Choose one of nine positions and move it with the two offset sliders; the preview updates as you go.',
    },
    {
      q: 'Why are see-through areas black in my JPEG?',
      a: 'JPEG has no transparency. If the base picture has transparent areas, save as PNG or WebP to keep them.',
    },
    {
      q: 'How large can the pictures be?',
      a: 'Each file can be up to 100 MB. The result has the base picture’s size unless your browser cannot draw that much: about 16.7 megapixels on an iPhone or iPad, about 100 on a computer. A larger result is scaled down and the tool says so.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Overlay another picture',
    intent: 'edit',
    relevance: 30,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, warnBytes: 30 * 1024 * 1024 },
});
