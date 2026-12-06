import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'grayscale-pdf',
  category: 'pdf',
  title: 'Grayscale PDF Converter for Printing',
  description:
    'Turn a color PDF into shades of gray for cheaper, predictable printing, keeping its text selectable or redrawing every page as gray images.',
  intro:
    'Color pages cost more to print, and some print shops and offices ask for black and white. This tool gives you a gray copy of a PDF in one of two ways.\n\nKeep text lays a gray blending layer over each page. The text, drawings and pictures underneath are untouched, so the file stays small, sharp and searchable, and readers that support PDF transparency, as current ones do, show and print it in gray. Redraw as images draws each page again as a true gray picture, comments and form fields included, for printers that must receive no color at all; the text is no longer selectable. Your files never leave your device.',
  keywords: [
    'black and white pdf',
    'greyscale pdf',
    'remove color from pdf',
    'monochrome pdf',
    'b&w pdf',
    'print without color',
    'save ink',
    'desaturate pdf',
    'gray pdf',
  ],
  related: [
    'pdf/invert-pdf-colors',
    'pdf/rasterize-pdf',
    'pdf/compress-pdf',
    'pdf/pdf-color-space-inspector',
    'pdf/pdf-to-images',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'Keep text: a white rectangle is painted over each whole page in the Saturation blend mode, which keeps the brightness of everything beneath it and removes its color.',
    'That layer runs in a background worker with pdf-lib. The original page content, fonts, links and bookmarks are kept as they were.',
    'Redraw as images: each page is drawn at the chosen resolution, converted to gray with the standard luma weights (30% red, 59% green, 11% blue) and stored as a lossless one-channel gray image.',
    'In both cases each page keeps its size, and white stays white.',
  ],
  faq: [
    {
      q: 'Which method should I choose?',
      a: 'Keep text suits reading and most office printing: the file stays small and searchable. Choose Redraw as images when a printer or print shop must receive a file with no color data in it, or when comments and form fields must turn gray as well.',
    },
    {
      q: 'Is the color really gone with Keep text?',
      a: 'It is hidden, not deleted. The original colors remain in the file underneath the gray layer, so a program that copies an image out of the page gets it in color. Anything that displays or prints the page as a whole shows it in gray.',
    },
    {
      q: 'Why are comments and form fields still in color?',
      a: 'Readers draw them above the page, on top of the gray layer. Redraw as images flattens them into the page picture, so they turn gray too.',
    },
    {
      q: 'Does it work on scanned or password-protected PDFs?',
      a: 'Scans work with either method. Password-protected or encrypted PDFs are refused; remove the protection first.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Make grayscale',
    intent: 'convert',
    relevance: 30,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 60 * 1024 * 1024 },
});
