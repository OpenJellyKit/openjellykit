import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/image-to-base64', {
  alt: 'Alt text for the HTML tag',
  altPlaceholder: 'A short description of the image',
  altHelp: 'Leave empty for a decorative image.',
  dropAnImage: 'Drop an image to encode',
  resultTitle: 'Base64',
  emptyHint: 'Choose an image to see it as a data URI, an HTML tag, a CSS rule and raw Base64.',
  reading: 'Reading the file',
  encoded: (format: string, size: string) => `${format} image encoded: ${size} of Base64 text`,
  format: 'Format',
  dimensions: 'Stored size',
  pixels: (width: number, height: number) => `${width} × ${height} px`,
  original: 'File size',
  encodedSize: 'Data URI length',
  growth: 'Growth',
  growthValue: (percent: string) => `+${percent}%`,
  dataUri: 'Data URI',
  html: 'HTML img tag',
  css: 'CSS background',
  raw: 'Raw Base64',
  largeNote:
    'Data URIs over a few kilobytes make pages and stylesheets slower to load and cannot be cached on their own. For a large image, a separate file is usually better.',
  animatedNote: 'This image is animated. The data URI keeps every frame.',
  notAnImage: 'That file is not an image this tool recognises.',
  notAnImageDetail:
    'It takes JPEG, PNG, GIF, WebP, AVIF, BMP, ICO, SVG, HEIC, TIFF and JPEG XL files.',
  empty: 'That file is empty.',
});
