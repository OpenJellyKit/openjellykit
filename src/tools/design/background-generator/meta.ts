import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'background-generator',
  category: 'design',
  title: 'Background Generator',
  description:
    'Make wallpapers and backgrounds (soft mesh, gradient, noise or pattern) at screen or custom sizes and save them as PNG or JPEG.',
  intro:
    'Pick a style and a size, adjust the colors, and save a finished image. Mesh scatters soft spots of up to four colors that melt into each other. Gradient blends the same colors along any angle. Noise is a single color with film grain. Pattern repeats dots, a grid, stripes or checks at the spacing and angle you choose.\n\nSizes include common desktop and phone screens, a square and a banner, or any custom size up to 8,192 pixels a side. A grain slider adds fine noise over every style, which also hides the banding that smooth gradients can show. The image is drawn in your browser and nothing is uploaded.',
  keywords: [
    'wallpaper',
    'desktop wallpaper',
    'phone wallpaper',
    'mesh gradient',
    'gradient image',
    'grain texture',
    'noise texture',
    'pattern image',
    'polka dots',
    'abstract background',
  ],
  related: [
    'design/css-gradient-generator',
    'design/css-blob-generator',
    'design/glassmorphism-generator',
    'design/palette-generator',
    'social/social-image-resizer',
  ],
  howItWorks: [
    'Everything is drawn on a canvas at the full output size, which the preview shows scaled down. The download is that canvas saved as PNG or JPEG.',
    'Mesh paints a radial gradient for each color, fading to the same color at zero opacity so the blends stay clean. The layout number places the spots, one per quarter of the image, so the same number always gives the same layout.',
    'Gradient follows the CSS rule for angles: 0° runs upwards, 90° to the right, and the line is long enough that the corners get the end colors.',
    'Grain and patterns are drawn as small repeating tiles, which keeps even a 4K image quick to redraw while you drag a slider.',
  ],
  faq: [
    {
      q: 'What is the largest image I can make?',
      a: 'Up to 8,192 pixels on a side and about 16.7 million pixels in total, the most that iPhones and iPads can draw. That covers a 4K screen. A larger custom size is refused with a message rather than silently giving a blank image.',
    },
    {
      q: 'PNG or JPEG?',
      a: 'PNG keeps every pixel exactly and suits patterns with crisp edges. JPEG makes much smaller files for mesh and gradient wallpapers, especially with grain, where its compression is hard to notice.',
    },
    {
      q: 'Why add grain to a gradient?',
      a: 'Smooth gradients across a large screen can show visible bands where one shade steps to the next. A little noise breaks those steps up, so the blend looks continuous.',
    },
  ],
  produces: { kinds: ['image/png', 'image/jpeg'] },
});
