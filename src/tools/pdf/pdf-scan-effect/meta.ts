import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-scan-effect',
  category: 'pdf',
  title: 'Make a PDF Look Scanned',
  description:
    'Turn a digital PDF into one that looks scanned: pages slightly tilted, grainy, softened and in grayscale, saved as a picture-only PDF.',
  intro:
    'Some offices, forms and portals still expect a document that has been printed, signed and scanned. This tool gives a PDF that look without the printer and the scanner: each page is drawn as a picture, laid a little crooked on the glass, softened, given film-like grain and the uneven lighting of a flatbed lamp, and saved as a new PDF of the same page sizes.\n\nChoose grayscale or colour, how tilted, grainy and soft the pages look, and the resolution. The same file always comes out the same way, so you can adjust one setting at a time. The result is pictures only: its text can no longer be selected or searched.',
  keywords: [
    'scanned look',
    'fake scan',
    'scanner effect',
    'photocopy look',
    'flatten pdf to image',
    'printed and scanned',
    'grain',
    'tilted pages',
  ],
  related: [
    'pdf/rasterize-pdf',
    'pdf/grayscale-pdf',
    'pdf/pdf-to-images',
    'pdf/compress-pdf',
    'image/image-filters',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'pdf.js, loaded from this site on first use, draws each page in your browser at 100, 150 or 200 dpi. Nothing is uploaded.',
    'The page is rotated by up to 0.6° (slight) or 1.6° (noticeable) and nudged off-centre, with the grey of a scanner lid showing at the edges.',
    'In a background worker the pixels are turned grey, blurred a little, given seeded grain, squeezed between off-white paper and dark grey toner, and darkened towards one edge.',
    'Each page is saved as a JPEG picture and placed on a page of the original size in a new PDF written with pdf-lib.',
  ],
  faq: [
    {
      q: 'Can the text still be selected or searched?',
      a: 'No. Every page becomes a picture, just as with a real scan. Keep the original PDF if you need the text.',
    },
    {
      q: 'Why is the result larger than the original?',
      a: 'Pictures of pages take more space than text. Choose 100 dpi for a smaller file, or less grain, which compresses better.',
    },
    {
      q: 'Will it look different each time?',
      a: 'No. The tilt, grain and lighting come from the file’s name and size, so the same file with the same settings always gives the same result.',
    },
    {
      q: 'Are there limits?',
      a: 'Each PDF can be up to 300 MB and 500 pages. Very large pages are drawn at a lower resolution so that phones can handle them. Password-protected files need their password removed first.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Make it look scanned',
    intent: 'convert',
    relevance: 15,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 50 * 1024 * 1024 },
});
