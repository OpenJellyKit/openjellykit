import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'font-preview',
  category: 'design',
  title: 'Font Preview',
  description:
    'Open TTF, OTF, WOFF and WOFF2 fonts to see specimens, every mapped character, OpenType features and name-table details.',
  intro:
    'Check a font before you install it, license it or ship it. Drop one or more font files to type your own sample text at any size, try its OpenType features on and off, and browse every character it maps.\n\nThe details panel reads the file itself: family and style names, version, designer, copyright and license entries, vertical metrics, weight class, embedding permission and, for variable fonts, the range of each axis. Fonts are never installed on your system and never leave this device.',
  keywords: [
    'font viewer',
    'typeface',
    'specimen',
    'glyphs',
    'character map',
    'ttf',
    'otf',
    'woff2',
    'opentype features',
    'variable font',
    'font metadata',
    'name table',
  ],
  related: [
    'design/font-pairing',
    'design/type-scale-generator',
    'design/css-clamp-generator',
    'design/px-rem-em-converter',
    'design/svg-viewer',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The file is parsed in a background worker by fontkit, an open-source font reader that also decompresses WOFF and WOFF2.',
    'For the specimen, the same bytes are handed to your browser as a temporary web font. It is removed when you close the font or leave the page, and nothing is installed.',
    'Characters are listed from the font’s character map in Unicode order, 256 at a time. Glyphs that no character maps to, such as alternates reached only through features, are counted but not listed.',
  ],
  faq: [
    {
      q: 'Why does the specimen fall back to another font?',
      a: 'Browsers check web fonts strictly and refuse some files that desktop systems accept, such as fonts with damaged tables. The details still come from the file, and a notice says when this happens.',
    },
    {
      q: 'Does it read font collections or old formats?',
      a: 'No. It reads single TrueType, OpenType, WOFF and WOFF2 fonts. Collections (.ttc, .otc), PostScript Type 1 and bitmap fonts are not supported.',
    },
    {
      q: 'Is the embedding permission a license?',
      a: 'No. It is a flag the font maker sets in the file to say how documents may embed the font. The license itself is a separate agreement; read the license entries in the details and the terms that came with the font.',
    },
    {
      q: 'How large a font can I open?',
      a: 'Files up to 50 MB, which covers large CJK and emoji fonts. Up to 20 fonts can be open at once.',
    },
  ],
  accepts: {
    kinds: ['font/ttf', 'font/otf', 'font/woff', 'font/woff2'],
    action: 'Preview font',
    intent: 'inspect',
    relevance: 85,
    bestFor: ['font/ttf', 'font/otf', 'font/woff', 'font/woff2'],
    prefersMany: true,
  },
  limits: {
    maxInputBytes: 50 * 1024 * 1024,
    warnBytes: 15 * 1024 * 1024,
    maxFiles: 20,
  },
});
