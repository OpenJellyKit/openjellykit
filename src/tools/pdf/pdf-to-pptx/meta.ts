import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-to-pptx',
  category: 'pdf',
  title: 'PDF to PowerPoint Converter',
  description:
    'Turn each page of a PDF into a PowerPoint slide that shows the page as a picture, at the resolution you choose, made in your browser.',
  intro:
    'Need to present a PDF from a slide deck, or drop a few of its pages between your own slides? This tool makes a PowerPoint .pptx file with one slide per page. Every slide holds a picture of its page, drawn at the resolution you pick, so charts, fonts and layouts look exactly as they do in the PDF.\n\nBecause the slides are pictures, the text on them cannot be edited, selected or searched in the presentation. Choose 150 DPI for screens and projectors, or 300 DPI when slides will be printed or zoomed; JPEG keeps the file small, PNG keeps text edges crisp. Each picture carries alternative text such as “Page 3 of report.pdf”, and the PDF never leaves your device.',
  keywords: [
    'pdf to pptx',
    'pdf to ppt',
    'pdf to slides',
    'pdf to presentation',
    'slide deck from pdf',
    'present a pdf',
    'pdf pages as slides',
    'handout to slides',
  ],
  related: [
    'pdf/pptx-to-pdf',
    'pdf/pdf-to-images',
    'pdf/pdf-to-long-image',
    'pdf/extract-pdf-pages',
    'pdf/compress-pdf',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'pdf.js reads the PDF in a background worker, using its fonts and decoders served from this site, and draws one page at a time onto a canvas at the chosen resolution.',
    'Each drawing is saved as JPEG or PNG and the canvas is released before the next page, so a long document never holds more than one page of pixels at once.',
    'The slide size follows the first page, within the 1 to 56 inches a side that presentation programs accept. Pages of another size or orientation are scaled to fit their slide and centred on white.',
    'The presentation file is written here from scratch: content types, relationships, a theme, a blank slide master and layout, one slide per page and the document properties, zipped together.',
  ],
  faq: [
    {
      q: 'Can I edit the text on the slides?',
      a: 'No. Each slide is a picture of its page, so the words cannot be edited, selected or searched in the presentation. You can still add your own text boxes, notes and slides around the pictures. To change the words themselves, edit the PDF first.',
    },
    {
      q: 'Which resolution and format should I choose?',
      a: '150 DPI looks sharp on screens and projectors. 300 DPI suits printing and zooming but makes a file about four times larger. JPEG keeps the file small; PNG keeps text edges perfectly crisp and is often several times larger.',
    },
    {
      q: 'What size are the slides?',
      a: 'The size of the first page you convert: a Letter page gives 8.5 × 11 inch slides. Presentation programs accept 1 to 56 inches a side, so a larger or smaller first page is scaled into that range. Pages of another size are fitted and centred.',
    },
    {
      q: 'How many pages can it convert?',
      a: 'Up to 500 pages at once, and up to 512 MB of pictures in one presentation. Use the Pages box (for example 1-50) to convert a long document in parts. Very large pages are drawn at a lower resolution when the browser cannot draw them at the one chosen, and the result says which.',
    },
    {
      q: 'Is my PDF uploaded?',
      a: 'No. The pages are drawn and the presentation is written in your browser. The PDF engine is downloaded from this site the first time you use it, after which the tool also works offline.',
    },
    {
      q: 'Can it open password-protected PDFs?',
      a: 'No. A PDF that needs a password to open is refused with a message; remove the password first. Damaged files are refused in plain words too.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Convert to PowerPoint',
    intent: 'convert',
    relevance: 55,
    demoteWhen: ['encrypted'],
  },
  produces: {
    kinds: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
