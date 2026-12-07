import { defineTool } from '@/lib/tool';

/*
 * A preset: renders design/svg-to-png set to JPEG on a white background so transparent vector
 * artwork does not turn black when saved as JPG.
 */
export default defineTool({
  slug: 'svg-to-jpg',
  category: 'design',
  title: 'SVG to JPG Converter',
  description:
    'Convert SVG vectors into crisp JPG images on a white or custom color background, at any scale or exact pixel size, locally in your browser.',
  intro:
    'Need a flat JPG from an SVG logo, icon or diagram for an email, slide deck or upload form that refuses vector files? Drop one or more SVGs here to rasterize them cleanly onto a white background — or pick any custom backdrop color — at 2× scale or exact pixel dimensions.\n\nBecause the SVG is drawn fresh at your target resolution rather than stretched from a small bitmap, edges stay razor sharp. Adjust JPEG quality from 1 to 100 and save files individually or as a single zip, with nothing uploaded.',
  keywords: [
    'svg to jpeg',
    'convert svg to jpg',
    'vector to jpg',
    'svg icon to jpg',
    'rasterize svg to jpg',
    'export svg as jpeg',
    'batch svg to jpg',
    'svg white background jpg',
  ],
  faq: [
    {
      q: 'Why is the background set to white by default?',
      a: 'JPEG does not support transparency; without a backdrop, transparent areas render black. White is selected automatically, and you can switch to any custom background color before converting.',
    },
    {
      q: 'How do I get a sharp high-resolution JPG from a small SVG?',
      a: 'Leave Scale at 2× or raise it up to 32×, or switch Size to By width or By height to enter exact pixels. The vector is redrawn at the target size so lines never blur.',
    },
    {
      q: 'Can I convert a whole folder of SVG files at once?',
      a: 'Yes. Drop up to 100 SVG files together and download each JPG separately or grab the whole batch in one zip file.',
    },
    {
      q: 'Why are linked fonts or external images missing in the JPG?',
      a: 'Browsers draw SVGs in an isolated sandbox that blocks external network requests. System fonts and embedded data-URL images render normally; convert custom text to outlines in your vector editor if needed.',
    },
  ],
  accepts: {
    kinds: ['image/svg+xml'],
    action: 'Convert to JPG',
    intent: 'convert',
    relevance: 72,
  },
  produces: { kinds: ['image/jpeg'] },
  preset: { of: 'design/svg-to-png', values: { format: 'jpeg', background: 'white' } },
});
