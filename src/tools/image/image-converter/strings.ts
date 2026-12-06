import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/image-converter', {
  saveAs: 'Save as',
  webp: 'WebP',
  avif: 'AVIF',
  quality: 'Quality',
  qualityHelp: 'Lower numbers make smaller files with more visible compression.',
  background: 'Background',
  backgroundHelp: 'JPEG has no transparency, so transparent areas are filled with this colour.',
  convertImages: 'Convert images',
  dropImagesHere: 'Drop images here',
  dropHint: 'HEIC, JPEG, PNG, WebP, GIF, BMP, AVIF, and TIFF where your browser opens it',
  describe: (width: number, height: number, format: string) => `${format}, ${width} × ${height} px`,
  describeUnsized: (format: string) => `${format} image`,
  describeAnimated: (width: number, height: number, format: string) =>
    `Animated ${format}, ${width} × ${height} px: only the first frame is kept`,
  describeAnimatedUnsized: (format: string) => `Animated ${format}: only the first frame is kept`,
  unknownFormat: 'Unrecognised file',
  cannotSave: (format: string) => `This browser cannot save ${format} images.`,
  cannotSaveDetail: (available: string) => `It can save ${available}. Choose one of those instead.`,
  unsupportedNotice: (formats: string, available: string) =>
    `This browser cannot save ${formats} images. It can save ${available}.`,
  notInThisBrowser: (format: string) => `${format} (not in this browser)`,
  and: (first: string, last: string) => `${first} and ${last}`,
  colors: 'Colours',
  colorsHelp:
    'GIF holds at most 256 colours, one of them kept for see-through areas when the picture has any. Fewer colours make a smaller file.',
  dither: 'Dithering',
  ditherDiffusion: 'Diffusion (smoothest gradients)',
  ditherPattern: 'Pattern (even texture)',
  ditherNone: 'None (flat colour areas)',
  ditherHelp:
    'Mixes nearby palette colours so gradients and photos do not break into bands. Pictures with few enough colours are kept exact, without dithering.',
  gifTooLarge: 'This picture is too large to save as a GIF here.',
  gifTooLargeDetail: (width: number, height: number, max: number) =>
    `It is ${width} × ${height} px; GIF output takes up to ${max} px a side. Resize it first.`,
  gif: 'GIF',
  gifBadPixels: 'The picture could not be read for GIF output.',
  encodingGif: 'Building the GIF palette',
  notesTitle: 'About the GIF files',
  notePartial: (name: string, count: number) =>
    `${name}: ${pluralize(count, 'pixel')} ${count === 1 ? 'was' : 'were'} partly see-through. GIF has no partial transparency, so each is now fully clear (under half opaque) or fully solid (half opaque or more), and soft edges look jagged.`,
  noteColors: (name: string, found: string, kept: number) =>
    `${name}: the picture has ${found} colours and the GIF keeps ${kept}, so gradients and fine shading are approximated.`,
  noteLarger: (name: string, from: string, to: string) =>
    `${name}: the GIF (${to}) is larger than the original (${from}). GIF compresses photos poorly; JPEG or WebP will usually be smaller.`,
});
