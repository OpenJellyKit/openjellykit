import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'svg-to-png',
  category: 'design',
  title: 'SVG to PNG Converter',
  description:
    'Turn SVG files into sharp PNG, JPEG or WebP images at any scale or exact pixel width or height, with a background of your choice.',
  intro:
    'Convert vector SVG files into bitmap images for places that do not accept SVG: app icons, slides, social posts, email and older software. Scale by a factor such as 2× for high-density screens, or set an exact width or height and let the other side follow the drawing’s proportions.\n\nThe SVG is redrawn at the target size rather than enlarged from a small bitmap, so edges stay crisp. Keep transparency in PNG or WebP, or put the drawing on white or any color. Convert one file or a whole batch and download them together.',
  keywords: [
    'svg to image',
    'rasterize svg',
    'svg to jpg',
    'svg to webp',
    'export svg as png',
    'svg icon to png',
    'vector to bitmap',
    'high resolution',
    'transparent background',
  ],
  related: [
    'image/image-to-svg-tracer',
    'design/svg-optimizer',
    'design/svg-inspector',
    'image/image-resizer',
    'image/image-compressor',
  ],
  howItWorks: [
    'The size the SVG describes itself at is read from its width and height, or from its viewBox when those are missing, and multiplied by your scale or fitted to your width or height.',
    'That size is written onto a copy of the SVG, adding a viewBox if it has none so the drawing scales instead of being cropped, and the browser draws it at full resolution.',
    'The drawing is placed on your background and saved as PNG, JPEG or WebP. Your original file is not changed.',
  ],
  faq: [
    {
      q: 'Why are fonts or images missing from the result?',
      a: 'Browsers draw an SVG image in isolation: it may not load external files, web fonts or linked images, and scripts do not run. Fonts installed on your device and images embedded as data URLs do appear. Convert text to outlines in your editor for an exact match.',
    },
    {
      q: 'How large can the output be?',
      a: 'Up to 16,384 pixels on a side and 16.8 megapixels in total (4096 × 4096), which every current browser, including Safari on iPhone, can draw. Input files can be up to 20 MB each.',
    },
    {
      q: 'What if my SVG has no width or height?',
      a: 'The size comes from its viewBox. If it has neither, browsers treat it as 300 × 150 pixels, and so does this tool. Choose an exact width or height to get the size you need.',
    },
    {
      q: 'Can I save WebP in Safari?',
      a: 'Safari cannot encode WebP from a drawing, so the tool tells you so instead of saving a PNG under the wrong name. Choose PNG or JPEG there.',
    },
  ],
  accepts: {
    kinds: ['image/svg+xml'],
    action: 'Convert to PNG',
    intent: 'convert',
    relevance: 85,
    bestFor: ['image/svg+xml'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  limits: { maxInputBytes: 20 * 1024 * 1024, maxFiles: 100, warnBytes: 5 * 1024 * 1024 },
});
