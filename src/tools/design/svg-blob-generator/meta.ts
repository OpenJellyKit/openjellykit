import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'svg-blob-generator',
  category: 'design',
  title: 'SVG Blob Generator',
  description:
    'Make random organic blob shapes as clean SVG paths, with controls for complexity, randomness and smoothness.',
  intro:
    'Soft, irregular blobs are a common backdrop for illustrations, avatars and hero sections. Choose how many points the outline passes through, how far they wander from a circle and how rounded the curve between them is, then fill the shape with a color or a two-color gradient, or draw it as an outline.\n\nEvery shape comes from a number: the same number always gives the same blob, and the settings live in the page address, so you can send someone the exact shape. Copy the SVG file or just the path data, or save the blob as a PNG.',
  keywords: [
    'organic shape',
    'random shape',
    'fluid shape',
    'svg path',
    'background blob',
    'abstract shape',
    'squiggle',
    'liquid shape',
  ],
  related: [
    'design/css-blob-generator',
    'design/svg-wave-generator',
    'design/svg-optimizer',
    'design/svg-path-editor',
    'design/mesh-gradient-generator',
  ],
  howItWorks: [
    'The outline starts as points spaced evenly around a circle. Randomness nudges each one along the circle and pulls it towards the middle, using a repeatable random sequence seeded by the shape number.',
    'A closed Catmull-Rom spline through the points becomes the cubic Bézier curves of the SVG path, so the shape has no corners. Lower smoothness flattens the curves towards straight lines.',
    'The circle is sized to leave room for the bulge of the curve and the outline width, so the shape always fits inside its square.',
  ],
  faq: [
    {
      q: 'How do I get the same blob again later?',
      a: 'Note the shape number and the other settings, or copy the page address: the settings are kept in it. The same settings always draw exactly the same blob.',
    },
    {
      q: 'What is the difference between this and the CSS blob generator?',
      a: 'The CSS one shapes a box with border-radius, which can only make egg-like ovals. This one draws a real SVG path, so it can make lumpier shapes with several bulges, outlines and gradients.',
    },
    {
      q: 'Can I edit the shape after downloading it?',
      a: 'Yes. The SVG is plain markup with one path, which any vector editor can open. Use the path data on its own if you want to drop the shape into an existing SVG or a clip-path.',
    },
    {
      q: 'How large can the blob be?',
      a: 'The square can be from 64 to 2048 pixels. The SVG scales cleanly to any size anyway; the size sets the coordinates and the PNG download.',
    },
  ],
  produces: { kinds: ['image/svg+xml', 'image/png', 'image/jpeg', 'image/webp'] },
});
