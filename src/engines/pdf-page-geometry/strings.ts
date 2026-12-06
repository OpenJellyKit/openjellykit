import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/pdf-page-geometry', {
  notANumber: (what: string) => `${what} must be a number.`,
  negative: (what: string) => `${what} cannot be negative.`,
  pageTooLarge: (width: number, height: number) =>
    `A page would be ${width} × ${height} mm, larger than a PDF page can be.`,
  pageTooLargeDetail: 'PDF pages can be at most 5080 mm (200 inches) on each side.',
  pageTooSmall: (width: number, height: number) =>
    `A page would be ${width} × ${height} mm, too small to keep.`,
  pageTooSmallDetail: 'Each side must stay at least 3 points (about 1.1 mm).',
});
