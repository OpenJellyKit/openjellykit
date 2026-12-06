import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'css-grid-generator',
  category: 'design',
  title: 'CSS Grid Generator',
  description:
    'Set grid columns, rows and gaps, paint named areas by dragging across cells, and copy the grid CSS with matching HTML.',
  intro:
    'Lay out a page or a component with CSS Grid without writing grid-template-areas by hand. Type the column and row sizes the way CSS takes them (1fr, 240px, auto, minmax(), repeat()), set the gaps, then drag across the cells to give a block of them an area name such as header or sidebar.\n\nThe preview is a real CSS grid drawn by your browser, so fr units, auto rows and gaps behave exactly as they will on your page. The CSS includes a rule per area, and the HTML has one element for each, ready to paste.',
  keywords: [
    'grid template areas',
    'layout builder',
    'grid-template-columns',
    'page layout',
    'css layout',
    'holy grail layout',
    'responsive grid',
  ],
  related: [
    'design/flexbox-playground',
    'design/spacing-scale-generator',
    'design/grid-snap-calculator',
    'design/css-clamp-generator',
  ],
  howItWorks: [
    'Columns and rows are CSS track lists. The tool reads each size and counts the tracks, expanding repeat() with a fixed count.',
    'Each cell of the painter is one row and column of the grid. Dragging over cells fills that rectangle with the area name; erase mode empties it.',
    'CSS needs every area to be a rectangle. If painting cuts an area into another shape, that area is removed and the tool says so.',
    'The named areas are also written as text, one line per row, which you can edit directly. The page address keeps the whole layout, so a copied link reopens it.',
  ],
  faq: [
    {
      q: 'Can I use repeat(auto-fill, …) or auto-fit?',
      a: 'Not here. Those make as many tracks as fit the page width, so there is no fixed set of cells to paint. Use a fixed count such as repeat(4, 1fr) to design the layout, then change it in your stylesheet.',
    },
    {
      q: 'How large a grid can I make?',
      a: 'Up to 12 columns and 12 rows, which covers page layouts and most component grids while keeping each cell large enough to tap.',
    },
    {
      q: 'Why did an area disappear when I painted?',
      a: 'An area in CSS Grid must be one rectangle. Painting through the middle of an area splits it, so the tool removes it rather than produce CSS a browser would ignore. Paint it again where you want it.',
    },
    {
      q: 'Can I use the keyboard instead of dragging?',
      a: 'Yes. Tab to a cell and press Enter to set one corner, then press Enter on the opposite corner to fill the rectangle. Escape cancels the first corner.',
    },
  ],
});
