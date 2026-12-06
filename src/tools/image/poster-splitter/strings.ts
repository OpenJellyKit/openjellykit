import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/poster-splitter', {
  paper: 'Paper',
  orientation: 'Sheets',
  fewestSheets: 'Best fit',
  portrait: 'Portrait',
  landscape: 'Landscape',
  sizeBy: 'Poster size by',
  sheetsAcross: 'Sheets across',
  posterWidth: 'Finished width',
  across: 'Sheets across',
  widthMm: 'Finished width',
  mm: 'mm',
  margin: 'Margin',
  marginHelp: 'Most printers cannot print the last 3 to 6 mm of a sheet.',
  overlap: 'Overlap',
  overlapHelp: 'Each sheet repeats this much of its neighbour, to line up and glue.',
  cutMarks: 'Cut marks',
  labels: 'Sheet labels (A1, B1…)',
  guide: 'Assembly page first',
  guideHelp: 'A page with the whole picture and the grid of sheets, to put them in order.',

  dropTitle: 'Drop an image to print as a poster',
  dropHint: 'JPEG, PNG, WebP and the other formats this browser opens. Nothing is uploaded.',
  chooseAnother: 'Choose another image',
  opening: 'Opening the image',
  settings: 'Paper and size',
  layout: 'Layout',
  previewAlt: (columns: number, rows: number) =>
    `The picture divided into ${columns} by ${rows} sheets`,
  make: 'Make the PDF',
  cancel: 'Cancel',
  download: 'Download PDF',
  preparing: 'Preparing',
  sheetOf: (done: number, total: number) => `Sheet ${done} of ${total}`,
  writing: 'Writing the PDF',
  done: (sheets: number, size: string) =>
    `Your poster PDF is ready: ${pluralize(sheets, 'sheet')}, ${size}.`,

  finishedSize: 'Finished poster',
  sizeCm: (width: number, height: number) =>
    `${formatNumber(width, 1)} × ${formatNumber(height, 1)} cm`,
  sizeIn: (width: number, height: number) =>
    `${formatNumber(width, 1)} × ${formatNumber(height, 1)} in`,
  sheets: 'Sheets',
  grid: (columns: number, rows: number, total: number) =>
    `${formatNumber(total)} (${formatNumber(columns)} × ${formatNumber(rows)})`,
  resolution: 'Picture resolution',
  dpi: (dpi: number) => `${formatNumber(dpi)} dpi`,
  paperRow: 'Paper',
  paperValue: (name: string, portrait: boolean) =>
    `${name}, ${portrait ? 'portrait' : 'landscape'}`,
  printableRow: 'Printed area per sheet',
  mmBox: (width: number, height: number) =>
    `${formatNumber(width, 1)} × ${formatNumber(height, 1)} mm`,
  imageRow: 'Image',
  pixels: (width: number, height: number) => `${formatNumber(width)} × ${formatNumber(height)} px`,
  summary: (width: number, height: number, sheets: number, dpi: number) =>
    `A ${formatNumber(width, 1)} × ${formatNumber(height, 1)} cm poster on ${pluralize(sheets, 'sheet')}, at ${formatNumber(dpi)} pixels per inch.`,

  soft: (dpi: number) =>
    `At ${formatNumber(dpi)} pixels per inch the picture will look soft or blocky up close. Use fewer sheets, or a larger image, for a sharper print; it can still look fine from a few metres away.`,
  fair: (dpi: number) =>
    `At ${formatNumber(dpi)} pixels per inch the print looks fine from a step back, though not sharp at reading distance.`,
  capped: (dpi: number) =>
    `The picture has more detail than paper shows, so each sheet stores it at ${formatNumber(dpi)} pixels per inch to keep the PDF small.`,
  actualSize:
    'Print at actual size (100%, not “fit to page”), or the sheets will not line up. Trim the left and top edge of each sheet at the cut marks, lay it over its neighbour up to the join marks, and tape.',
  noRoomForMarks: (mm: number) =>
    `Cut and join marks need a margin of at least ${formatNumber(mm)} mm, so they are left out. The overlap is still printed.`,
  noRoomForLabels: (mm: number) =>
    `Sheet labels need a margin of at least ${formatNumber(mm)} mm, so they are left out. The sheets come in order: left to right, then top to bottom.`,

  noImage: 'The image has no pixels to print.',
  unknownPaper: 'Choose one of the listed paper sizes.',
  marginTooLarge: (mm: number) =>
    `The margin leaves less than ${formatNumber(mm)} mm to print on. Choose a smaller margin.`,
  overlapTooLarge:
    'The overlap is more than half of what each sheet prints. Choose a smaller overlap or margin.',
  acrossRange: (max: number) => `Choose from 1 to ${formatNumber(max)} sheets across.`,
  widthRange: (min: number, max: number) =>
    `Choose a finished width from ${formatNumber(min)} to ${formatNumber(max)} mm.`,
  tooManySheets: (sheets: number, max: number) =>
    `That would take ${formatNumber(sheets)} sheets, more than the ${formatNumber(max)} this tool makes. Choose fewer sheets across, a smaller width or larger paper.`,

  // Printed in the PDF with a standard font: keep these to plain Latin characters.
  sheetLabel: (code: string, row: number, column: string, index: number, total: number) =>
    `${code}: row ${row}, column ${column} (sheet ${index} of ${total})`,
  guideTitle: 'How to put the poster together',
  guideSize: (width: number, height: number, columns: number, rows: number) =>
    `Finished size ${formatNumber(width, 1)} x ${formatNumber(height, 1)} cm, ${formatNumber(columns)} sheets across and ${formatNumber(rows)} down.`,
  guideStep1: '1. Print every sheet at actual size (100%), not "fit to page".',
  guideStep2:
    '2. Trim the left and top edge of each sheet at the cut marks, except where the edge is the poster edge.',
  guideStep3:
    '3. Lay each sheet over its left and upper neighbour, edge on the join marks, match the picture and tape.',
});
