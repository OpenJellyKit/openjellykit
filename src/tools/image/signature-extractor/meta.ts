import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'signature-extractor',
  category: 'image',
  title: 'Signature Extractor',
  description:
    'Lift a handwritten signature off a photo or scan of paper into a transparent PNG, trimmed and optionally recolored.',
  intro:
    'Sign a sheet of plain paper, take a photo of it, and drop the photo here. The paper is removed, the ink is kept on a transparent background, and the result is trimmed to the signature, ready to place on a document, a contract template or an email footer.\n\nThe ink can keep its own color or be made solid black, blue or any color you choose. Shadows and uneven light across the page are handled by comparing each pixel with its surroundings rather than with one fixed level, and stray specks of dust can be removed. The photo never leaves your device.',
  keywords: [
    'transparent signature',
    'signature png',
    'remove background from signature',
    'digital signature image',
    'scan signature',
    'sign documents',
    'handwriting',
    'ink',
    'e-signature',
  ],
  related: [
    'pdf/sign-pdf',
    'image/signature-generator',
    'image/image-converter',
    'image/image-resizer',
    'image/dominant-color-extractor',
    'image/image-compressor',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Your browser decodes the photo, the right way up, and a copy is scaled down if needed so its longer side is at most 3,600 pixels.',
    'Each pixel is compared with the average brightness of a square around it (adaptive thresholding). Pixels clearly darker than their surroundings become ink, so a shadow that darkens one corner of the page does not.',
    'Edge pixels get partial transparency so strokes stay smooth, and isolated dots smaller than a pen point are dropped when "Remove specks" is on.',
    'The ink keeps its color or takes the one you pick, the picture is cropped to the ink plus your padding, and it is saved as a PNG with a transparent background. The work runs in a background worker.',
  ],
  faq: [
    {
      q: 'How should I photograph my signature?',
      a: 'Sign with a dark pen on plain white or light paper, hold the phone straight above it so the signature fills most of the frame, and avoid strong shadows. Daylight or an even room light works best.',
    },
    {
      q: 'Parts of the signature are missing or the paper texture shows. What do I change?',
      a: 'Raise the sensitivity when faint or thin strokes disappear, and lower it when grain, lines or shadows come through as ink.',
    },
    {
      q: 'Is the result a legally valid electronic signature?',
      a: 'It is an image of your handwritten signature. Whether pasting an image counts as signing depends on the document and the law where you are; many contracts need a proper e-signature service.',
    },
    {
      q: 'Can it handle ruled or colored paper?',
      a: 'Faint ruled lines on light paper are usually lighter than ink and are removed, but dark lines or strongly patterned paper can be kept as ink. Plain paper gives the cleanest result.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Files up to 60 MB. Pictures larger than 3,600 pixels on the longer side are scaled down to that before the ink is separated, which is far more than a signature needs.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Extract a signature',
    intent: 'extract',
    relevance: 20,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  limits: { maxInputBytes: 60 * 1024 * 1024, warnBytes: 25 * 1024 * 1024 },
});
