import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'mesh-gradient-generator',
  category: 'design',
  title: 'Mesh Gradient Generator',
  description:
    'Blend two to five soft color points into a mesh gradient and save it as PNG, JPEG or WebP, or copy it as layered CSS.',
  intro:
    'Choose a background and up to five colors, then place each one with its across and down sliders. The colors melt into each other the way mesh gradients in design apps do, which makes them good for hero sections, slide backgrounds, wallpapers and social images.\n\nDownload the result at common sizes up to 4K, or copy the CSS: a stack of radial gradients that draws the same picture in any modern browser at any size, with no image file at all.',
  keywords: [
    'blurry gradient',
    'aurora background',
    'gradient background',
    'soft gradient',
    'blob background',
    'radial gradient',
    'wallpaper',
    'hero background',
    'freeform gradient',
    'css background',
  ],
  related: [
    'design/css-gradient-generator',
    'design/palette-generator',
    'design/random-color-generator',
    'design/color-converter',
  ],
  howItWorks: [
    'Each color point is a radial gradient that starts fully opaque at its position and fades to transparent along a smooth S-shaped curve, so no edge is visible.',
    'The points are layered over the background in order, the first at the bottom. Where they overlap, the colors mix the way stacked translucent layers do.',
    'Spread sets the size of each point as a share of the image width and height, so the same CSS keeps its look when the box it fills changes shape.',
    'The download is drawn on a canvas with exactly the same layers and stops as the CSS.',
  ],
  faq: [
    {
      q: 'Can I drag the color points on the preview?',
      a: 'Not yet. Positions are set with the across and down sliders for each color, which also work with the keyboard and keep the design in the page address for sharing.',
    },
    {
      q: 'Why do I see faint bands in the image?',
      a: 'Smooth gradients between similar colors can show steps in 8-bit images, especially in JPEG. PNG keeps the most detail; a slightly larger spread or more contrasting colors also helps.',
    },
    {
      q: 'Will the CSS look exactly like the download?',
      a: 'Very nearly. Both use the same layers and stops. Browsers blend translucent gradient colors in slightly different ways, so a pixel-level comparison may differ by a shade.',
    },
  ],
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
});
