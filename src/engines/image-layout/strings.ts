import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/image-layout', {
  noImages: 'Add at least one image.',
  badImageSize: 'Every image needs a width and height of at least one pixel.',
  badCount: (what: string, min: number, max: number) =>
    `${what} must be a whole number from ${min} to ${max}.`,
  columns: 'Columns',
  rows: 'Rows',
  badGap: 'Spacing and margins must be whole numbers of pixels, zero or more.',
  tooSmallToSplit: (width: number, height: number, columns: number, rows: number) =>
    `A ${width} × ${height} pixel image cannot be cut into ${columns} columns and ${rows} rows: every tile needs at least one pixel.`,
  pageTooSmall: 'The page is too small for that many columns and margins. Choose fewer columns.',
});
