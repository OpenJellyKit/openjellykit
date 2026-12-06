import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/pdf-color-space-inspector', {
  dropTitle: 'Drop a PDF here',
  dropHint: 'Read on this device. Nothing is uploaded.',
  resultTitle: 'Color report',
  emptyHint: 'Choose a PDF to see the color spaces of its images and artwork, and its annotations.',
  readingFile: 'Reading the file',

  summary: (images: number, models: string) =>
    `${pluralize(images, 'image')}; color spaces found: ${models}.`,
  summaryNoColor: (images: number) => `${pluralize(images, 'image')}; no color spaces found.`,
  summaryLocked: 'This PDF is encrypted, and its color spaces cannot be read without the password.',
  lockedHint: 'Remove the password with the owner’s permission, then inspect the unlocked copy.',
  listJoin: ', ',

  modelGray: 'Gray',
  modelRgb: 'RGB',
  modelCmyk: 'CMYK',
  modelLab: 'Lab',
  modelSpot: 'Spot',
  modelOther: 'Other',

  images: 'Images',
  imagesTitle: 'Images',
  page: 'Pages',
  size: 'Size (px)',
  colorSpace: 'Color space',
  bits: 'Bits',
  compression: 'Compression',
  pixels: (width: string, height: string) => `${width} × ${height}`,
  none: 'None',
  unknownValue: '?',

  csIcc: (components: string) => `ICC-based, ${components} channels`,
  csIccNamed: (components: string, profile: string) =>
    `ICC-based, ${components} channels (${profile})`,
  csIndexed: (colors: string, base: string) => `Indexed, ${colors} colors on ${base}`,
  csSeparation: (colorant: string, base: string) => `Separation “${colorant}” (alternate ${base})`,
  csDeviceN: (colorants: string, base: string) => `DeviceN: ${colorants} (alternate ${base})`,
  csPattern: 'Pattern',
  csPatternOn: (base: string) => `Pattern on ${base}`,
  csInImage: 'Embedded in the JPEG 2000 data',
  csStencil: 'Stencil mask (painted in the fill color)',
  csNone: 'Not stated',
  withMask: (label: string) => `${label}, with transparency`,

  otherTitle: 'Color spaces for artwork and transparency',
  usedAs: 'Used as',
  sourceResource: 'Named color space',
  sourceShading: 'Gradient (shading)',
  sourceGroup: 'Transparency blending space',

  annotationsTitle: 'Annotations',
  annotationType: 'Type',
  count: 'Count',
  prints: 'Printable',
  printsCount: (printable: number, total: number) => `${printable} of ${total}`,
  hiddenCount: (count: number) => `${count} hidden`,

  outputIntentTitle: 'Output intent',
  outputCondition: 'Condition',
  outputProfile: 'Profile',
  outputType: 'Type',

  rgbNote: (count: number) =>
    `${pluralize(count, 'image is', 'images are')} RGB. For printing on a press, RGB is converted to CMYK by the printer or its software, and saturated colors can shift.`,
  cmykRgbNote:
    'This file mixes RGB and CMYK. That is normal for office printing; for a press, check that the RGB images convert the way you expect.',
  spotNote: (names: string) => `Spot colors (separate inks): ${names}.`,
  annotationsNote: (count: number) =>
    `${pluralize(count, 'annotation is', 'annotations are')} not set to print. Comments and form widgets without the print flag disappear on paper.`,
  noOutputIntentNote:
    'No output intent: the file does not say which printing condition its colors were prepared for. PDF/X requires one.',
  imageRowsCapped: (shown: number, total: number) =>
    `The table shows the first ${shown} of ${total} images.`,
  truncatedNote:
    'This PDF is very large; the walk through its resources stopped early, so these lists may be incomplete.',
  scopeNote:
    'Color spaces are read from the images and resources each page reaches, including forms and annotation appearances. Text and vector colors set directly in the drawing instructions, and inline images, are not listed.',
});
