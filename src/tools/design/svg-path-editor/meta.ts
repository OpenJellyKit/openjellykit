import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'svg-path-editor',
  category: 'design',
  title: 'SVG Path Editor & Visualizer',
  description:
    'Parse, edit, transform and preview SVG path data (d) with live anchors, Bézier handles, relative/absolute conversion, scaling and SVG export.',
  intro:
    'Paste an SVG path string or drop an .svg file to inspect every command on a live coordinate grid. Drag anchor points and Bézier control handles directly on the canvas, or edit individual coordinates in the command list while watching the path update.\n\nConvert paths between absolute and relative commands, scale, translate, mirror, normalize to the origin, round decimal precision or minify the path string. Everything runs in your browser, and you can copy the path data, copy full SVG markup or download an .svg file.',
  keywords: [
    'svg path editor',
    'svg path visualizer',
    'svg path',
    'svg d attribute',
    'bezier curve editor',
    'svg path converter',
    'absolute to relative svg',
    'scale svg path',
    'svg path parser',
    'svg path minify',
    'path data',
  ],
  related: [
    'design/svg-optimizer',
    'design/svg-viewer',
    'design/svg-blob-generator',
    'design/clip-path-maker',
    'design/svg-inspector',
  ],
  howItWorks: [
    'The parser follows the SVG path grammar for all twenty commands (M, L, H, V, C, S, Q, T, A and Z in uppercase and lowercase), including implicit repeated commands, sign-separated numbers and compact arc flags.',
    'Curves and elliptical arcs are sampled mathematically to find the true bounding box and total length, so the preview grid, normalization and horizontal or vertical mirroring stay accurate even when control handles extend outside the curve.',
    'Converting between absolute and relative commands resolves each segment against the running cursor and subpath start point, preserving the exact rendered geometry.',
    'Dragging an anchor or control handle on the canvas maps pointer movement back into SVG user units and updates only that command’s coordinates.',
  ],
  faq: [
    {
      q: 'Can I paste a full <svg> file instead of just the d attribute?',
      a: 'Yes. Paste full SVG markup or open an .svg file and the editor automatically extracts the first <path d="..."> attribute. You can also paste raw path commands directly.',
    },
    {
      q: 'Why does converting to relative keep the first M uppercase?',
      a: 'In SVG path syntax, an initial lowercase m is treated identically to an uppercase M for its first coordinate pair, while subsequent pairs become relative lines. Keeping the leading M uppercase matches standard SVG convention and avoids surprises when concatenating paths.',
    },
    {
      q: 'What does Minify do to my path string?',
      a: 'Minify removes unnecessary spaces, drops repeated command letters where implicit repeats are valid, strips leading zeros from fractional decimals such as 0.5 to .5, and packs arc flags tightly without changing the rendered shape.',
    },
    {
      q: 'Does flipping a path preserve elliptical arcs?',
      a: 'Yes. Mirroring horizontally or vertically reflects each endpoint, negates the arc rotation angle and flips the sweep flag so elliptical arcs mirror accurately instead of bowing inward.',
    },
    {
      q: 'Are my SVG files uploaded anywhere?',
      a: 'No. Parsing, canvas rendering, transforms and SVG export all happen locally inside your browser tab.',
    },
  ],
  accepts: {
    kinds: ['image/svg+xml'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Edit SVG path',
    intent: 'edit',
    relevance: 40,
  },
  produces: { kinds: ['image/svg+xml'] },
  limits: { maxInputBytes: 2 * 1024 * 1024, maxTextBytes: 512 * 1024 },
});
