import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'remove-solid-background',
  category: 'image',
  title: 'Remove Solid Background',
  description:
    'Make a flat background colour transparent, from the edges inwards or everywhere, and save the result as a PNG.',
  intro:
    'For logos, product shots on a plain backdrop, screenshots and scanned drawings: anything that sits on one even colour. The tool finds that colour from the border of the picture, or you choose it, and turns it transparent, with a tolerance for slight variation and an optional soft edge.\n\nBy default only background connected to the edges is removed, so the same colour inside the subject (white eyes, the counter of a letter O) stays. Switch to Everywhere to clear every matching pixel. This is colour matching, not subject detection: a busy or gradient background in a photo needs a different tool.',
  keywords: [
    'transparent background',
    'make background transparent',
    'remove backdrop',
    'cut out logo',
    'flood fill',
    'magic wand',
    'png transparency',
    'delete background colour',
    'remove background color',
  ],
  related: [
    'image/remove-white-background',
    'image/chroma-key-remover',
    'image/signature-extractor',
    'image/image-converter',
    'image/image-resizer',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Each image is decoded by your browser the right way up; for an animated file only the first frame is used.',
    'The background colour is the most common colour along the border, unless you choose one. Every pixel is compared with it by its distance in red, green and blue.',
    'Connected to the edges: a fill spreads inwards from the border through matching pixels and stops at anything that differs by more than the tolerance. Everywhere: every matching pixel is cleared.',
    'Pixels just beyond the tolerance become partly transparent when Soft edge is above zero. The work runs in a background thread, and the result is saved as PNG.',
  ],
  faq: [
    {
      q: 'Why did some of the background stay?',
      a: 'Either it differs from the background colour by more than the tolerance (shadows and gradients often do), or, in edge mode, it is enclosed by the subject so the fill cannot reach it. Raise the tolerance a little, or switch to Everywhere.',
    },
    {
      q: 'Why did part of my subject disappear?',
      a: 'Parts of the subject close in colour to the background, and touching it, are removed with it. Lower the tolerance, or stay in edge mode so that enclosed areas are kept.',
    },
    {
      q: 'Can it cut a person out of a photo?',
      a: 'Only if they stand in front of an even, plain colour. It matches colours; it does not recognise people or objects. For a green or blue screen use the chroma key tool, which handles uneven lighting on the screen better.',
    },
    {
      q: 'How large can the images be?',
      a: 'Files up to 100 MB each and pictures up to 40 megapixels, or about 16 megapixels on iPhones and iPads, whose browsers cannot draw larger canvases. Everything stays on your device.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Make background transparent',
    intent: 'edit',
    relevance: 40,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, maxFiles: 100, warnBytes: 30 * 1024 * 1024 },
});
