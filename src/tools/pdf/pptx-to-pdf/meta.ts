import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pptx-to-pdf',
  category: 'pdf',
  title: 'PowerPoint to PDF Converter',
  description:
    'Turn a PowerPoint .pptx into a PDF with one page per slide, keeping text, pictures, simple shapes and tables where the slides put them.',
  intro:
    'Drop a .pptx presentation and get a PDF with one page per slide, at the slide’s own size, made in your browser without PowerPoint or an upload. Titles and bullets land where the slide layout puts them, in their sizes and theme colours; pictures, rectangles, ellipses, lines and arrows, tables and backgrounds are drawn, and the text stays selectable. Choose a range of slides, and add the speaker notes as extra pages if you want them.\n\nThis is a best-effort conversion, not a copy of PowerPoint’s own export. Charts, SmartArt, gradients, shadows, WordArt effects, animations and video are not drawn, and text is set in Liberation Sans rather than the deck’s fonts, so lines can break differently. After converting, the tool lists by slide everything it left out or drew differently.',
  keywords: [
    'pptx to pdf',
    'ppt to pdf',
    'slides to pdf',
    'presentation to pdf',
    'convert slide deck',
    'speaker notes',
    'handout',
    'keynote export',
    'offline converter',
  ],
  related: [
    'pdf/docx-to-pdf',
    'pdf/images-to-pdf',
    'pdf/merge-pdf',
    'pdf/compress-pdf',
    'pdf/split-pdf',
    'pdf/pdf-to-images',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The .pptx file is unpacked and its slides, layouts, masters and theme are read in a background worker. Text with no position of its own takes the place, size and colour its layout and master give it.',
    'Each slide is drawn on a PDF page of the slide’s size: background, pictures (cropped as on the slide), shapes with their fills and outlines, tables, and text wrapped in its box. Text that would overflow its box in the substitute font is shrunk to fit.',
    'Text is embedded in Liberation Sans, so it can be selected and searched, and covers Latin, Greek and Cyrillic. A preview of the first page is drawn with pdf.js once the PDF is ready.',
  ],
  faq: [
    {
      q: 'Will the PDF look exactly like my slides?',
      a: 'Close, not exact. Positions, sizes, colours, pictures, simple shapes and tables are kept. Charts, SmartArt, gradients (drawn in one colour), shadows, WordArt effects and animations are not, and the deck’s fonts are replaced by Liberation Sans. The report after converting names what was left out, slide by slide. For an exact copy, use Save as PDF in PowerPoint.',
    },
    {
      q: 'Can it convert old .ppt files or Keynote files?',
      a: 'No, only .pptx. Open a .ppt or Keynote file in PowerPoint, Keynote, LibreOffice or Google Slides and save or export it as .pptx first. Password-protected presentations must be unlocked first too.',
    },
    {
      q: 'How do I include the speaker notes?',
      a: 'Set Speaker notes to “After each slide” or “At the end”. Each slide’s notes are added as their own page, the size of a slide, headed with the slide number, and run onto more pages when they are long.',
    },
    {
      q: 'How large a presentation can it handle?',
      a: 'Files up to 300 MB, and up to 1,000 slides at a time (choose a range for more). Sound and video inside the file are skipped without being unpacked, so they do not count against memory.',
    },
    {
      q: 'Which languages work?',
      a: 'Text in Latin, Greek and Cyrillic scripts. Characters outside them, such as Chinese or emoji, are left out and listed in the report. Right-to-left and Indic scripts are refused, because they would read wrongly.',
    },
    {
      q: 'Is my presentation uploaded?',
      a: 'No. It is read and converted in your browser and never leaves your device. The fonts are loaded from this site the first time and kept for offline use.',
    },
  ],
  accepts: {
    kinds: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
    maxFiles: 1,
    action: 'Convert to PDF',
    intent: 'convert',
    relevance: 85,
    bestFor: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
