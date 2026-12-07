import { defineStrings } from '@/lib/strings';

/** Every user-visible string for Text Encoding Converter & Mojibake Fixer. */
export const s = defineStrings('files/text-encoding-converter', {
  modeLabel: 'Mode',
  modeConvert: 'Convert file',
  modeMojibake: 'Fix mojibake',

  sourcePane: 'Source',
  previewPane: 'Decoded',
  hexPane: 'Bytes (first 64)',
  mojibakeInputPane: 'Garbled',
  mojibakeOutputPane: 'Repaired',

  uploadFile: 'Load file',
  uploadFileHint: 'Load a local text, CSV, subtitle, log, or source file',
  clear: 'Clear',
  samplesLabel: 'Samples:',
  sampleWin1252: 'Windows-1252 CSV',
  sampleUtf16: 'UTF-16LE + BOM',
  sampleShiftJis: 'Shift_JIS note',

  mojibakeSampleCp1252: 'UTF-8 as CP1252',
  mojibakeSampleDouble: 'Double UTF-8',
  mojibakeSampleCyrillic: 'Cyrillic mojibake',

  sourceEncodingLabel: 'Source encoding',
  sourceAutoBase: 'Auto-detect',
  targetEncodingLabel: 'Target encoding',
  fallbackLabel: 'Unmappable chars',
  autoOption: (detected: string) => `Auto-detect (${detected})`,
  fileTooLarge: 'This file exceeds the 50 MB in-browser limit.',
  fileReadFailed: 'Could not read that file in the browser.',
  dropHint: 'Loaded file:',
  mojibakeFilename: 'repaired-utf8.txt',

  fallbackReplace: 'Replace with ?',
  fallbackEntity: 'HTML entities (&#x…;)',
  fallbackEscape: 'Unicode escapes (\\uXXXX)',
  fallbackStrip: 'Omit unmappable',

  statDetected: 'Detected',
  statBom: 'BOM signature',
  statSize: 'Byte size',
  statChanges: 'Conversion',
  statNone: '—',
  statBomNone: 'None',
  statBomDetail: (hex: string) => `Prefix: ${hex}`,
  statBomClean: 'No BOM bytes',
  statConfidence: (pct: number) => `${pct}% confidence`,
  statSizeDetail: (outBytes: number, delta: number) => {
    if (delta === 0) return `${outBytes} B (same size)`;
    const sign = delta > 0 ? '+' : '';
    return `${outBytes} B (${sign}${delta} B)`;
  },
  statChangesClean: 'Lossless',
  statChangesLossy: (count: number) => `${count} unmappable`,
  statChangesDetail: (lines: number, eol: string) =>
    `${lines} ${lines === 1 ? 'line' : 'lines'} · ${eol}`,

  copy: 'Copy',
  copyTextWhat: 'Copy decoded text',
  copyFixedWhat: 'Copy repaired text',
  download: 'Download',
  downloadWhat: (filename: string) => `Download ${filename}`,
  sourceBytesLabel: 'Source bytes',
  targetBytesLabel: 'Converted bytes',
  bomTag: 'BOM',
  candidatesHeading: 'Top encoding candidates',
  unmappableWarning: (count: number, target: string) =>
    `${count} ${count === 1 ? 'character cannot' : 'characters cannot'} be represented directly in ${target} and ${count === 1 ? 'was' : 'were'} handled using the selected fallback.`,
  decodeError: 'Strict decoding reported invalid byte sequences; switched to replacement mode.',
  fileLoadedStatus: (name: string, bytes: string) => `Loaded ${name} (${bytes})`,
  emptyTitle: 'No file loaded',
  emptyText: 'Drop or load a local file, or pick one of the binary encoding samples above.',

  mojibakeLabel: 'Paste garbled text',
  mojibakePlaceholder: 'Paste mojibake like "CafÃ© â€” â‚¬12.50"…',
  mojibakeBestBadge: 'Best match',
  mojibakeCandidateLabel: 'Repair hypothesis',
  mojibakeNoIssueTitle: 'Text already looks clean',
  mojibakeNoIssueText:
    'No reversible UTF-8 mojibake pattern was detected in this text. If you have the original raw file, switch to Convert file mode to decode its exact bytes.',
  mojibakeFixedBanner: (pattern: string) => `Recovered using: ${pattern}`,
  mojibakeScoreLabel: (charsFixed: number) =>
    `${charsFixed} garbled ${charsFixed === 1 ? 'sequence' : 'sequences'} resolved`,

  eolLf: 'LF',
  eolCrlf: 'CRLF',
  eolCr: 'CR',
  eolMixed: 'Mixed EOL',
  eolNone: 'Single line',

  privacyNotice:
    'Encoding detection, transcoding, hex byte inspection, and mojibake repair run 100% locally in your browser with zero file uploads.',

  // Encoding display names
  encUtf8: 'UTF-8',
  encUtf8Bom: 'UTF-8 with BOM',
  encAscii: 'US-ASCII (7-bit)',
  encUtf16le: 'UTF-16 LE',
  encUtf16leBom: 'UTF-16 LE with BOM',
  encUtf16be: 'UTF-16 BE',
  encUtf16beBom: 'UTF-16 BE with BOM',
  encUtf32leBom: 'UTF-32 LE with BOM',
  encUtf32beBom: 'UTF-32 BE with BOM',
  encWindows1252: 'Windows-1252 (CP1252 / Western)',
  encIso88591: 'ISO-8859-1 (Latin-1)',
  encIso885915: 'ISO-8859-15 (Latin-9 / Euro)',
  encWindows1250: 'Windows-1250 (Central European)',
  encWindows1251: 'Windows-1251 (Cyrillic)',
  encKoi8r: 'KOI8-R (Cyrillic)',
  encShiftJis: 'Shift_JIS (Japanese)',
  encEucJp: 'EUC-JP (Japanese)',
  encGbk: 'GBK (Simplified Chinese)',
  encBig5: 'Big5 (Traditional Chinese)',
  encEucKr: 'EUC-KR (Korean)',

  shortUtf8: 'UTF-8',
  shortAscii: 'US-ASCII',
  shortUtf16le: 'UTF-16 LE',
  shortUtf16be: 'UTF-16 BE',
  shortUtf32le: 'UTF-32 LE',
  shortUtf32be: 'UTF-32 BE',
  shortWindows1252: 'Windows-1252',
  shortIso88591: 'ISO-8859-1',
  shortIso885915: 'ISO-8859-15',
  shortWindows1250: 'Windows-1250',
  shortWindows1251: 'Windows-1251',
  shortKoi8r: 'KOI8-R',
  shortShiftJis: 'Shift_JIS',
  shortEucJp: 'EUC-JP',
  shortGbk: 'GBK',
  shortBig5: 'Big5',
  shortEucKr: 'EUC-KR',

  patternUtf8AsCp1252: 'UTF-8 read as Windows-1252',
  patternUtf8AsLatin1: 'UTF-8 read as ISO-8859-1',
  patternDoubleUtf8Cp1252: 'Double-encoded UTF-8 (Windows-1252)',
  patternDoubleUtf8Latin1: 'Double-encoded UTF-8 (ISO-8859-1)',
  patternUtf8AsCp1251: 'UTF-8 read as Windows-1251',
  patternUtf8AsCp1250: 'UTF-8 read as Windows-1250',
  patternCp1251AsCp1252: 'Windows-1251 read as Windows-1252',

  sampleCsvBody: [
    'item,region,price,notes',
    '“Espresso Blend”,Café Montmartre,€14.50,Fresh roast — 250g bag',
    '“Crème Brûlée”,Zürich Bakery,€9.75,Best served chilled…',
    '“Jalapeño Salsa”,San José Co-op,€6.20,Mild–medium heat',
  ].join('\r\n'),
  sampleUtf16Body: [
    'Release Notes — v2.4',
    '• Fixed Euro (€) and em-dash (—) rendering in exported reports.',
    '• Added localization for Español, Français, Deutsch, and 日本語.',
  ].join('\r\n'),
  sampleMojibakeCp1252:
    'CafÃ© Montmartre â€” â€œFresh espressoâ€\u009d for â‚¬4.50 (ZÃ¼rich & SÃ£o Paulo)',
  sampleMojibakeDouble:
    'ResumÃƒÂ© for FranÃƒÂ§ois - naÃƒÂ¯ve & faÃƒÂ§ade (ZÃƒÂ¼rich & SÃƒÂ£o Paulo)',
  sampleMojibakeCyrillic: 'Ïðèâåò, ìèð! Òåñò êîäèðîâêè Windows-1251.',
});
