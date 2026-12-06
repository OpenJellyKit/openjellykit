import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'dashed-border-generator',
  category: 'design',
  title: 'Dashed Border Generator',
  description:
    'Design dashed and dotted borders with exact dash length, gap, corner radius and optional animation, as CSS.',
  intro:
    'The CSS border property gives you dashes, but not their length, their spacing or their ends: each browser draws border-style: dashed its own way. This tool draws the border as a small SVG instead and puts it behind the element as a background image, so you choose the dash length, the gap, the line width, rounded or flat ends and the corner radius, and it looks the same everywhere.\n\nTurn on animation for a moving "marching ants" border, often used for drop zones and selections. The CSS it writes includes a still version for people who have asked their system for less motion.',
  keywords: [
    'dotted border',
    'custom border',
    'border dash length',
    'marching ants',
    'animated border',
    'stroke dasharray',
    'drop zone border',
    'svg border',
  ],
  related: [
    'design/border-radius-generator',
    'design/box-shadow-generator',
    'design/css-button-generator',
    'design/svg-wave-generator',
    'design/css-keyframes-generator',
  ],
  howItWorks: [
    'A rectangle that fills the element is stroked with stroke-dasharray. Its stroke is centred on the edge and the outer half falls outside, so the stroke is drawn at twice the line width you choose.',
    'Round and square ends reach past each dash, so that reach is taken off the dash and added to the gap. The dash length and spacing you set are what you see.',
    'Animation moves stroke-dashoffset by exactly one dash and one gap per loop, so the movement never jumps.',
    'The SVG is escaped into a data URI rather than Base64, which keeps the CSS short and still readable.',
  ],
  faq: [
    {
      q: 'Why not just use border-style: dashed?',
      a: 'Because CSS does not let you set the dash length or the gap, and browsers draw dashed borders differently, especially around rounded corners. A background image gives you the same border in every browser.',
    },
    {
      q: 'How do I make a dotted border?',
      a: 'Set the dash length to 0 and the ends to Round. Each dot is then as wide as the line, and the gap sets how far apart they are.',
    },
    {
      q: 'Does the border take up space like a real border?',
      a: 'No. It is painted inside the element as a background, so it does not change the element size. Add padding if your content should keep clear of it.',
    },
    {
      q: 'Will the animation run for people who prefer less motion?',
      a: 'The CSS includes a prefers-reduced-motion rule that swaps in a still border, and the preview here also stays still when your system asks for less motion.',
    },
  ],
  produces: { kinds: ['image/svg+xml'] },
});
