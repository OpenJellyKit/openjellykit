import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'text-encoding-converter',
  category: 'files',
  title: 'Text Encoding Converter & Mojibake Fixer',
  description:
    'Detect file encodings (UTF-8, UTF-16, Windows-1252, Latin-1, Shift-JIS), convert charsets with or without BOM, and fix garbled mojibake locally.',
  intro:
    'When a text file, CSV export, or subtitle track is saved in one character encoding and opened in another, accented letters, currency symbols, and smart quotes turn into garbled characters like "CafÃ©" or "â‚¬12.50".\n\nDrop any local text file—or inspect built-in samples—to detect its encoding, BOM signature, and byte layout, then convert it cleanly to UTF-8, UTF-16, UTF-32, Windows-1252, ISO-8859-1, Windows-1251, or ASCII. You can also paste already-garbled mojibake text to test common misreadings and recover the original UTF-8 text in one click, 100% locally in your browser.',
  keywords: [
    'text encoding converter',
    'charset converter',
    'utf-8 converter',
    'windows-1252 to utf-8',
    'latin-1 to utf-8',
    'iso-8859-1 to utf-8',
    'utf-16 to utf-8',
    'shift-jis to utf-8',
    'mojibake fixer',
    'fix garbled text',
    'detect file encoding',
    'ansi to utf-8',
    'character encoding',
  ],
  related: [
    'files/bom-remover',
    'files/line-ending-converter',
    'files/hex-viewer',
    'files/file-inspector',
    'files/vcf-contacts-converter',
    'data/csv-cleaner',
  ],
  howItWorks: [
    'Incoming bytes are checked first for Unicode Byte Order Marks (UTF-8 EF BB BF, UTF-16LE FF FE, UTF-16BE FE FF, and UTF-32 signatures) and null-byte spacing patterns.',
    'When no BOM is present, the detector validates strict UTF-8 sequences and scores legacy single-byte and CJK encodings (Windows-1252, ISO-8859-1, Windows-1251, Shift_JIS, GBK, EUC-KR) by valid sequence ratio and C1 punctuation heuristics.',
    'Conversion decodes the file with the selected source charset and re-encodes every code point into the target charset, reporting any unmappable characters and applying your chosen fallback strategy.',
    'Mojibake repair reverses common single-byte and double-encoded UTF-8 misreadings by mapping pasted characters back to their original bytes and validating strict UTF-8 output.',
  ],
  faq: [
    {
      q: 'What is the difference between UTF-8 and UTF-8 with BOM?',
      a: 'UTF-8 without BOM is the standard for web pages, JSON, source code, and Unix tools. UTF-8 with BOM prepends the three bytes EF BB BF, which helps some desktop spreadsheet programs recognize non-ASCII characters in CSV files automatically.',
    },
    {
      q: 'Why do smart quotes and the Euro sign break between ISO-8859-1 and Windows-1252?',
      a: 'ISO-8859-1 leaves byte values 0x80–0x9F unused as control codes, whereas Windows-1252 places the Euro sign (€), em-dash (—), ellipsis (…), and curly quotes (“ ”) in that range. Decoding a Windows-1252 file as UTF-8 or ISO-8859-1 drops or garbles those characters.',
    },
    {
      q: 'How does the Mojibake Fixer work?',
      a: 'When UTF-8 bytes are mistakenly read as Windows-1252 or Latin-1 and then re-saved as UTF-8, each original multibyte sequence expands into recognizable accented pairs (such as "Ã©" for "é"). The fixer reverses that byte mapping and verifies that the recovered bytes form valid UTF-8.',
    },
    {
      q: 'Are my files or pasted text uploaded to a server?',
      a: 'No. Encoding detection, transcoding, hex inspection, and mojibake repair all run locally inside your browser tab with zero network requests.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    action: 'Convert text encoding',
    intent: 'convert',
    relevance: 25,
  },
  produces: { kinds: ['textual'] },
  limits: { maxInputBytes: 50 * 1024 * 1024, warnBytes: 10 * 1024 * 1024 },
});
