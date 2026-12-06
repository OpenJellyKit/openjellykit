import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-page-dimensions', {
  boxUnit: 'Show boxes in',
  points: 'Points',
  millimetres: 'Millimetres',
  inches: 'Inches',
  dropTitle: 'Drop a PDF here',
  dropHint: 'Read on your device. Nothing is uploaded.',
  resultTitle: 'Page sizes',
  emptyHint: 'Add a PDF to list the size of every page.',
  reading: 'Reading page sizes',
  oneSize: (pages: number, size: string) => `${pluralize(pages, 'page')}, all ${size}`,
  mixedSizes: (pages: number, sizes: number) =>
    `${pluralize(pages, 'page')} in ${formatNumber(sizes, 0)} different sizes`,
  pages: 'Pages',
  commonSize: 'Most common size',
  distinctSizes: 'Different sizes',
  orientations: 'Orientation',
  orientationMix: (portrait: number, landscape: number, square: number) =>
    [
      portrait > 0 ? `${formatNumber(portrait, 0)} portrait` : '',
      landscape > 0 ? `${formatNumber(landscape, 0)} landscape` : '',
      square > 0 ? `${formatNumber(square, 0)} square` : '',
    ]
      .filter(Boolean)
      .join(', '),
  portrait: 'Portrait',
  landscape: 'Landscape',
  square: 'Square',
  sizeWithOrientation: (size: string, orientation: 'portrait' | 'landscape' | 'square') =>
    `${size} ${{ portrait: 'portrait', landscape: 'landscape', square: 'square' }[orientation]}`,
  custom: 'Custom',
  nearPaper: (name: string, offMm: string) => `Custom, near ${name} (${offMm} mm off)`,
  pageTable: 'Every page, as displayed',
  page: 'Page',
  sizePt: 'Points',
  sizeMm: 'Millimetres',
  sizeIn: 'Inches',
  paper: 'Paper',
  orientation: 'Orientation',
  rotation: 'Rotation',
  degrees: (value: number) => `${value}°`,
  boxTable: (unit: 'pt' | 'mm' | 'in') =>
    `Page boxes, in ${{ pt: 'points', mm: 'millimetres', in: 'inches' }[unit]}`,
  media: 'Media',
  crop: 'Crop',
  bleed: 'Bleed',
  trim: 'Trim',
  art: 'Art',
  notSet: 'Not set',
  dimensions: (width: string, height: string) => `${width} × ${height}`,
  encryptedNote:
    'This PDF is encrypted. Page sizes are not, so they were read without unlocking it.',
  userUnitNote:
    'Some pages set a user unit, which scales their measurements. The sizes shown include it.',
  displayNote:
    'Sizes are as a PDF reader displays the page: the crop box, turned by the page’s rotation. The boxes table shows each box as stored, before rotation.',
  tableCut: (shown: number, total: number) =>
    `Listing the first ${formatNumber(shown, 0)} of ${formatNumber(total, 0)} pages. The summary covers every page.`,
});
