import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'text-shadow-generator',
  category: 'design',
  title: 'Text Shadow Generator',
  description:
    'Build text-shadow CSS by eye: soft custom layers, long 3D extrusions, hard offsets and glows, previewed live on words you type.',
  intro:
    'Type a word, pick a style and adjust it while the preview redraws. Custom gives you one or two soft layers with offset, blur, color and opacity. Long 3D stacks one-pixel steps in any direction to extrude the letters. Hard offset is a single crisp copy behind the text, the retro poster look. Glow stacks blurs of growing size for a neon halo.\n\nThe result is plain CSS that works on any text element. Copy the whole declaration or only the value.',
  keywords: [
    'long shadow',
    '3d text',
    'neon text',
    'glow effect',
    'retro text',
    'css text effect',
    'letter shadow',
    'heading style',
  ],
  related: [
    'design/box-shadow-generator',
    'design/css-gradient-generator',
    'design/color-converter',
    'design/neo-brutalism-generator',
  ],
  howItWorks: [
    'Every style is turned into a list of text-shadow layers. Custom and hard offset write one or two layers; long 3D writes one layer per pixel of depth; glow writes one to five layers.',
    'A long shadow moves one pixel per layer along the direction you set, using sine and cosine, so diagonal steps are rounded to two decimal places.',
    'With fade switched on, each step of a long shadow is a little more transparent than the one before, so the extrusion melts into the background.',
    'The settings, including the preview text, are kept in the page address so you can bookmark a style or share it as a link.',
  ],
  faq: [
    {
      q: 'Does a long shadow with many layers slow a page down?',
      a: 'A few dozen layers on a heading is fine in current browsers. Depth is capped at 80 layers here; use long shadows on short headings rather than body text, where every glyph would repeat the work.',
    },
    {
      q: 'Can text-shadow have spread like box-shadow?',
      a: 'No. The text-shadow property only takes horizontal and vertical offsets, a blur radius and a color, so there is no spread or inset control in this tool.',
    },
    {
      q: 'Is the preview text included in the CSS?',
      a: 'No. The text is only there to judge the effect. The copied CSS is the same whatever you type, and it applies to any text you put it on.',
    },
  ],
  produces: { kinds: ['text/css'] },
});
