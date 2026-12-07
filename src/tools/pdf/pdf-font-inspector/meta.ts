import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-font-inspector',
  category: 'pdf',
  title: 'PDF Font Inspector',
  description:
    'List every font a PDF uses, with its type and encoding, and whether it is embedded, subset or left for the reader to substitute.',
  intro:
    'A PDF that leaves a font out looks different on every computer that opens it, and print shops send such files back. Drop a PDF here to see each font it uses: its name, its type (TrueType, Type 1, CFF, Type 3 or a CID font), its encoding, whether the font program is embedded in full or as a subset, whether it carries a Unicode map for copying text, and the pages that use it.\n\nFonts that are not embedded are flagged, with the 14 standard fonts that every reader supplies told apart from those a reader has to guess. The file is read on your device and is never uploaded.',
  keywords: [
    'embedded fonts',
    'pdf fonts list',
    'check fonts in pdf',
    'font not embedded',
    'subset fonts',
    'pdffonts',
    'missing fonts',
    'print preflight',
    'type 3 fonts',
    'tounicode',
  ],
  related: [
    'pdf/pdf-structure-inspector',
    'pdf/pdf-color-space-inspector',
    'pdf/pdf-version-checker',
    'pdf/pdf-to-text',
    'pdf/compress-pdf',
  ],
  howItWorks: [
    'Each page’s resources are followed, including form XObjects, tiling patterns, Type 3 font resources and annotation appearances, and every font dictionary they reach is listed once, with the pages that reach it.',
    'A font counts as embedded when its descriptor holds a font program (FontFile, FontFile2 or FontFile3). Type 3 fonts draw their glyphs with PDF operators, so they are always in the file.',
    'A name that starts with six capital letters and a plus sign, such as ABCDEF+Arial, marks a subset: only the characters used were embedded.',
  ],
  faq: [
    {
      q: 'What does “substituted” mean?',
      a: 'The font is named but not included. The reader picks one of its own fonts instead, so the text may wrap, space or look differently. Embedding the font when exporting the PDF fixes it.',
    },
    {
      q: 'Is a subset font a problem?',
      a: 'Not for viewing or printing; it is the normal way to keep files small. It only matters if someone needs to edit the text with characters that were not used.',
    },
    {
      q: 'Why are some fonts listed that I cannot see on the page?',
      a: 'This tool reads the fonts each page’s resources point to, not the drawing instructions. A font a page lists but never uses is still shown.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Files up to 300 MB are accepted. Very large files take a few seconds, and for extremely complex ones the walk stops early and says that the list may be incomplete.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'List fonts',
    intent: 'inspect',
    relevance: 20,
    demoteWhen: ['encrypted'],
  },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 80 * 1024 * 1024 },
  preset: { of: 'pdf/pdf-structure-inspector', values: { view: 'fonts' } },
});
