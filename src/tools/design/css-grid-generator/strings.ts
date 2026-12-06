import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/css-grid-generator', {
  controlsTitle: 'Grid',
  reset: 'Reset grid',
  columns: 'Columns',
  columnsHelp: 'Track sizes separated by spaces: 1fr, 200px, auto, minmax(), repeat(3, 1fr)…',
  rows: 'Rows',
  rowsHelp: 'The same, for the rows. Rows sized in fr share the preview’s height.',
  columnGap: 'Column gap',
  rowGap: 'Row gap',
  px: 'px',
  areas: 'Named areas',
  areasHelp:
    'One line per row, one name per column. A dot leaves a cell empty. Painting on the grid writes this for you.',
  selector: 'Container class',
  selectorHelp: 'The class name the CSS and HTML use for the grid.',
  editorTitle: 'Paint areas',
  brush: 'Area name',
  mode: 'Brush',
  paint: 'Paint',
  erase: 'Erase',
  clearAreas: 'Clear all areas',
  defaultBrush: 'content',
  fitAreas: 'Fit the areas to the grid',
  editorHint:
    'Drag across cells to give them the area name. With a keyboard, press Enter on one corner and then on the opposite corner.',
  cellLabel: (row: number, column: number, name: string | null) =>
    name ? `Row ${row}, column ${column}: ${name}` : `Row ${row}, column ${column}: empty`,
  anchorSet: (row: number, column: number) =>
    `Corner set at row ${row}, column ${column}. Choose the opposite corner.`,
  previewTitle: 'Preview',
  previewAlt: (columns: number, rows: number, areas: number) =>
    `A grid of ${columns} columns and ${rows} rows with ${areas} named areas`,
  cssTitle: 'CSS',
  htmlTitle: 'HTML',
  copy: 'Copy',
  removed: (names: string) =>
    `Removed ${names}: painting cut it into a shape that is not a rectangle.`,
  noTracks: 'Give the grid at least one column and one row.',
  badTrack: (token: string) => `“${token}” is not a track size this tool understands.`,
  badTrackDetail:
    'Use lengths (200px, 2rem, 30%), fr, auto, min-content, max-content, minmax(), fit-content() or repeat().',
  autoRepeat:
    'repeat(auto-fill, …) and repeat(auto-fit, …) depend on the page width, so this tool cannot draw a fixed number of cells for them.',
  badRepeatCount: 'The count in repeat() must be a whole number from 1 to 12.',
  lineNames: 'Named grid lines in square brackets are not supported here; name areas instead.',
  tooManyTracks: (max: number) => `This tool draws at most ${max} columns and ${max} rows.`,
  areaRowCount: (areaRows: number, rows: number) =>
    `The areas have ${areaRows} lines but the grid has ${rows} rows.`,
  areaColumnCount: (line: number, found: number, columns: number) =>
    `Line ${line} of the areas names ${found} cells but the grid has ${columns} columns.`,
  badAreaName: (name: string) =>
    `“${name}” cannot be an area name. Use letters, digits, hyphens and underscores, starting with a letter.`,
  reservedAreaName: (name: string) =>
    `“${name}” is a CSS keyword, so grid-area would not read it as an area name. Choose another name.`,
  notRectangle: (name: string) => `The area “${name}” is not a rectangle. Every area must be one.`,
  badSelector:
    'The class name must start with a letter and use only letters, digits, hyphens and underscores.',
  sampleAreas: 'header header header\nsidebar main main\nfooter footer footer',
});
