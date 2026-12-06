import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'svg-to-react-component',
  category: 'design',
  title: 'SVG to React Component',
  description:
    'Turn SVG markup into a React component in TypeScript or JavaScript, with size and color props and JSX-ready attributes.',
  intro:
    'Paste an icon or illustration as SVG, or open an .svg file, and get a React function component you can drop into a project. Attributes are renamed the way JSX expects (class to className, stroke-width to strokeWidth, xlink:href to xlinkHref), inline styles become style objects, and text and style sheets are escaped so they compile.\n\nOptionally the fixed width and height become a size prop, and every fill and stroke color becomes currentColor driven by a color prop, so one component serves every size and theme. Editor leftovers, comments, scripts and event handlers are left out.',
  keywords: [
    'svg to jsx',
    'svgr',
    'react icon',
    'tsx',
    'icon component',
    'inline svg',
    'convert svg',
  ],
  related: [
    'design/svg-optimizer',
    'design/svg-viewer',
    'design/svg-sprite-builder',
    'design/svg-inspector',
    'design/svg-to-png',
  ],
  howItWorks: [
    'The SVG is read as XML in your browser. A file that is not well-formed is reported with the line and column of the problem.',
    'Each attribute is renamed to its React prop. Namespaced editor attributes (inkscape:, sodipodi: and the like), xmlns declarations, event handlers and javascript: links are dropped.',
    'With the size prop, the root’s width and height are replaced by size, and a viewBox is added from them if the SVG had none, so the drawing scales.',
    'With the color prop, fill and stroke colors become currentColor; none, url() references and gradient stop colors are kept as they are.',
  ],
  faq: [
    {
      q: 'Should I optimize the SVG first?',
      a: 'It helps. Exports from drawing apps often carry hidden groups, long decimals and unused definitions. Run the file through the SVG optimizer on this site first, then convert the smaller result.',
    },
    {
      q: 'What happens to a multicolor icon?',
      a: 'Turn the color prop off and its colors are kept as written. With the color prop on, every fill and stroke color becomes the single color you pass in.',
    },
    {
      q: 'Will two copies of the component clash?',
      a: 'They can if the SVG uses ids, for gradients, masks or clip paths, because ids are shared across the page. Icons without defs are unaffected. For ones with defs, rename the ids per use.',
    },
    {
      q: 'How large an SVG can it convert?',
      a: 'Up to 2 MB of markup, which covers icons and most illustrations. Nothing is uploaded: the conversion runs in your browser.',
    },
  ],
  accepts: {
    kinds: ['image/svg+xml'],
    maxFiles: 1,
    action: 'Make a React component',
    intent: 'convert',
    relevance: 35,
  },
  produces: { kinds: ['text/javascript'] },
  limits: { maxTextBytes: 2 * 1024 * 1024 },
});
