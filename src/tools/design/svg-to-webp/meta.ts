import { defineTool } from '@/lib/tool';

/*
 * A preset: renders design/svg-to-png set to WebP with transparency preserved for lightweight
 * web graphics.
 */
export default defineTool({
  slug: 'svg-to-webp',
  category: 'design',
  title: 'SVG to WebP Converter',
  description:
    'Export SVG illustrations and icons to compact WebP images with transparency preserved, at any scale or exact pixel dimensions, right in your browser.',
  intro:
    'Turn vector SVG artwork into lightweight WebP images ready for web pages, app assets and fast-loading thumbnails. Transparency is kept by default, or you can place the graphic on white or any custom color.\n\nScale cleanly by a multiplier such as 2× or set an exact pixel width or height, tune WebP quality, and convert a single file or a batch locally with zero uploads.',
  keywords: [
    'convert svg to webp',
    'vector to webp',
    'svg icon to webp',
    'transparent svg to webp',
    'rasterize svg to webp',
    'batch svg to webp',
    'export svg as webp',
  ],
  faq: [
    {
      q: 'Does SVG to WebP keep transparent backgrounds?',
      a: 'Yes. Transparency is kept by default. Switch Background to White or Custom if you want a solid backdrop behind the vector.',
    },
    {
      q: 'Why does WebP export say it is unavailable in Safari?',
      a: 'Safari cannot encode WebP directly from a browser canvas. Rather than saving a PNG under a .webp name, the tool reports it honestly — switch Format to PNG or JPEG there, or use Chrome, Edge or Firefox for WebP.',
    },
    {
      q: 'How large can the exported WebP be?',
      a: 'Up to 16,384 pixels on a side and 16.8 megapixels total, drawn directly from the vector so edges stay crisp at high DPI.',
    },
  ],
  accepts: {
    kinds: ['image/svg+xml'],
    action: 'Convert to WebP',
    intent: 'convert',
    relevance: 65,
  },
  produces: { kinds: ['image/webp'] },
  preset: { of: 'design/svg-to-png', values: { format: 'webp', background: 'transparent' } },
});
