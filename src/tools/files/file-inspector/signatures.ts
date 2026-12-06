/* eslint-disable toolbox/no-hardcoded-strings -- signature bytes, extensions and MIME types are identifiers matched against files, not prose. Format names come from strings.ts. */
import { s } from './strings';

/**
 * Identifies a file from its leading bytes (and, for ZIP files, from the
 * central directory at its end). Written from the published layouts of each
 * format; every rule is covered by a test with a hand-built header.
 */

export type Kind =
  | 'image'
  | 'audio'
  | 'video'
  | 'archive'
  | 'document'
  | 'font'
  | 'executable'
  | 'database'
  | 'text'
  | 'data';

/** Formats that share a container, so a different extension of the same family is plausible. */
export type Family = 'zip' | 'ole' | 'isobmff' | 'riff' | 'matroska' | 'ogg' | 'text';

export type Detected = {
  /** Stable id of the format, used to choose metadata readers. */
  id: string;
  /** The format's own name. */
  name: string;
  kind: Kind;
  mime: string;
  /** Extensions this format is saved with, the usual one first. */
  exts: readonly string[];
  family?: Family;
};

export const FAMILY_EXTS: Record<Family, readonly string[]> = {
  zip: [
    'zip',
    'docx',
    'docm',
    'xlsx',
    'xlsm',
    'pptx',
    'pptm',
    'odt',
    'ods',
    'odp',
    'odg',
    'epub',
    'jar',
    'apk',
    'aab',
    'ipa',
    'xpi',
    'kmz',
    '3mf',
    'vsix',
    'nupkg',
    'whl',
    'aar',
    'xps',
    'oxps',
    'cbz',
    'usdz',
    'sketch',
  ],
  ole: ['doc', 'dot', 'xls', 'xlt', 'ppt', 'pot', 'msi', 'msg', 'vsd', 'pub', 'mpp'],
  isobmff: [
    'mp4',
    'm4a',
    'm4v',
    'm4b',
    'm4p',
    'mov',
    '3gp',
    '3g2',
    'heic',
    'heif',
    'avif',
    'f4v',
    'cr3',
  ],
  riff: ['wav', 'avi', 'webp', 'ani', 'rmi'],
  matroska: ['mkv', 'webm', 'mka', 'mks', 'mk3d'],
  ogg: ['ogg', 'oga', 'ogv', 'opus', 'spx'],
  text: [
    'txt',
    'text',
    'csv',
    'tsv',
    'json',
    'jsonl',
    'ndjson',
    'md',
    'markdown',
    'xml',
    'html',
    'htm',
    'xhtml',
    'css',
    'js',
    'mjs',
    'cjs',
    'jsx',
    'ts',
    'tsx',
    'svg',
    'yaml',
    'yml',
    'toml',
    'ini',
    'cfg',
    'conf',
    'env',
    'log',
    'sql',
    'py',
    'rb',
    'go',
    'rs',
    'java',
    'kt',
    'swift',
    'c',
    'h',
    'cpp',
    'hpp',
    'cs',
    'php',
    'pl',
    'lua',
    'r',
    'sh',
    'bash',
    'zsh',
    'bat',
    'cmd',
    'ps1',
    'tex',
    'srt',
    'vtt',
    'ics',
    'vcf',
    'gpx',
    'kml',
    'geojson',
    'plist',
    'properties',
    'gitignore',
    'eml',
    'rss',
    'atom',
    'diff',
    'patch',
  ],
};

type Rule = { test: (b: Uint8Array) => boolean; type: Detected };

function at(bytes: Uint8Array, offset: number, pattern: string | readonly number[]): boolean {
  const length = pattern.length;
  if (offset + length > bytes.length) return false;
  for (let i = 0; i < length; i++) {
    const want = typeof pattern === 'string' ? pattern.charCodeAt(i) : pattern[i];
    if (bytes[offset + i] !== want) return false;
  }
  return true;
}

function u32be(b: Uint8Array, o: number): number {
  return (
    (((b[o] ?? 0) << 24) | ((b[o + 1] ?? 0) << 16) | ((b[o + 2] ?? 0) << 8) | (b[o + 3] ?? 0)) >>> 0
  );
}

function u32le(b: Uint8Array, o: number): number {
  return (
    ((b[o] ?? 0) | ((b[o + 1] ?? 0) << 8) | ((b[o + 2] ?? 0) << 16) | ((b[o + 3] ?? 0) << 24)) >>> 0
  );
}

function u16le(b: Uint8Array, o: number): number {
  return (b[o] ?? 0) | ((b[o + 1] ?? 0) << 8);
}

function ascii(b: Uint8Array, start: number, end: number): string {
  let out = '';
  for (let i = start; i < Math.min(end, b.length); i++) out += String.fromCharCode(b[i] ?? 0);
  return out;
}

/** Position of `needle` in `haystack`, or -1. */
export function indexOfBytes(haystack: Uint8Array, needle: string, from = 0): number {
  if (needle.length === 0) return -1;
  const first = needle.charCodeAt(0);
  outer: for (let i = from; i <= haystack.length - needle.length; i++) {
    if (haystack[i] !== first) continue;
    for (let j = 1; j < needle.length; j++) {
      if (haystack[i + j] !== needle.charCodeAt(j)) continue outer;
    }
    return i;
  }
  return -1;
}

const t = (
  id: string,
  name: string,
  kind: Kind,
  mime: string,
  exts: readonly string[],
  family?: Family,
): Detected => (family ? { id, name, kind, mime, exts, family } : { id, name, kind, mime, exts });

export const TYPES = {
  png: t('png', s.fmtPng, 'image', 'image/png', ['png']),
  apng: t('apng', s.fmtApng, 'image', 'image/apng', ['png', 'apng']),
  jpeg: t('jpeg', s.fmtJpeg, 'image', 'image/jpeg', ['jpg', 'jpeg', 'jpe', 'jfif']),
  gif: t('gif', s.fmtGif, 'image', 'image/gif', ['gif']),
  webp: t('webp', s.fmtWebp, 'image', 'image/webp', ['webp'], 'riff'),
  bmp: t('bmp', s.fmtBmp, 'image', 'image/bmp', ['bmp', 'dib']),
  tiff: t('tiff', s.fmtTiff, 'image', 'image/tiff', ['tif', 'tiff', 'dng', 'nef', 'arw', 'cr2']),
  ico: t('ico', s.fmtIco, 'image', 'image/x-icon', ['ico']),
  cur: t('cur', s.fmtCur, 'image', 'image/x-icon', ['cur']),
  icns: t('icns', s.fmtIcns, 'image', 'image/icns', ['icns']),
  psd: t('psd', s.fmtPsd, 'image', 'image/vnd.adobe.photoshop', ['psd', 'psb']),
  heic: t('heic', s.fmtHeic, 'image', 'image/heic', ['heic', 'heif'], 'isobmff'),
  heif: t('heif', s.fmtHeif, 'image', 'image/heif', ['heif', 'heic'], 'isobmff'),
  avif: t('avif', s.fmtAvif, 'image', 'image/avif', ['avif'], 'isobmff'),
  jxl: t('jxl', s.fmtJxl, 'image', 'image/jxl', ['jxl']),
  jp2: t('jp2', s.fmtJp2, 'image', 'image/jp2', ['jp2', 'j2k', 'jpf', 'jpx']),
  cr3: t('cr3', s.fmtCr3, 'image', 'image/x-canon-cr3', ['cr3'], 'isobmff'),
  mp4: t('mp4', s.fmtMp4, 'video', 'video/mp4', ['mp4', 'm4v', 'm4a', 'f4v'], 'isobmff'),
  m4a: t('m4a', s.fmtM4a, 'audio', 'audio/mp4', ['m4a', 'm4b', 'm4p'], 'isobmff'),
  m4v: t('m4v', s.fmtM4v, 'video', 'video/x-m4v', ['m4v', 'mp4'], 'isobmff'),
  mov: t('mov', s.fmtMov, 'video', 'video/quicktime', ['mov', 'qt'], 'isobmff'),
  threegp: t('3gp', s.fmtThreegp, 'video', 'video/3gpp', ['3gp', '3g2'], 'isobmff'),
  webm: t('webm', s.fmtWebm, 'video', 'video/webm', ['webm'], 'matroska'),
  mkv: t('mkv', s.fmtMkv, 'video', 'video/x-matroska', ['mkv', 'mka', 'mks', 'mk3d'], 'matroska'),
  avi: t('avi', s.fmtAvi, 'video', 'video/x-msvideo', ['avi'], 'riff'),
  flv: t('flv', s.fmtFlv, 'video', 'video/x-flv', ['flv']),
  mpegps: t('mpegps', s.fmtMpegps, 'video', 'video/mpeg', ['mpg', 'mpeg', 'vob']),
  wav: t('wav', s.fmtWav, 'audio', 'audio/wav', ['wav', 'wave'], 'riff'),
  aiff: t('aiff', s.fmtAiff, 'audio', 'audio/aiff', ['aif', 'aiff', 'aifc']),
  mp3: t('mp3', s.fmtMp3, 'audio', 'audio/mpeg', ['mp3']),
  mpa: t('mpa', s.fmtMpa, 'audio', 'audio/mpeg', ['mp2', 'mpa', 'mp1']),
  aac: t('aac', s.fmtAac, 'audio', 'audio/aac', ['aac']),
  flac: t('flac', s.fmtFlac, 'audio', 'audio/flac', ['flac']),
  ogg: t('ogg', s.fmtOgg, 'audio', 'audio/ogg', ['ogg', 'oga', 'ogv'], 'ogg'),
  opus: t('opus', s.fmtOpus, 'audio', 'audio/ogg', ['opus', 'ogg', 'oga'], 'ogg'),
  vorbis: t('vorbis', s.fmtVorbis, 'audio', 'audio/ogg', ['ogg', 'oga'], 'ogg'),
  theora: t('theora', s.fmtTheora, 'video', 'video/ogg', ['ogv', 'ogg'], 'ogg'),
  midi: t('midi', s.fmtMidi, 'audio', 'audio/midi', ['mid', 'midi', 'kar']),
  pdf: t('pdf', s.fmtPdf, 'document', 'application/pdf', ['pdf', 'ai']),
  postscript: t('postscript', s.fmtPostscript, 'document', 'application/postscript', ['ps', 'eps']),
  rtf: t('rtf', s.fmtRtf, 'document', 'application/rtf', ['rtf']),
  ole: t('ole', s.fmtOle, 'document', 'application/x-ole-storage', FAMILY_EXTS.ole, 'ole'),
  zip: t('zip', s.fmtZip, 'archive', 'application/zip', ['zip'], 'zip'),
  docx: t(
    'docx',
    s.fmtDocx,
    'document',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ['docx', 'docm', 'dotx'],
    'zip',
  ),
  xlsx: t(
    'xlsx',
    s.fmtXlsx,
    'document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ['xlsx', 'xlsm', 'xltx'],
    'zip',
  ),
  pptx: t(
    'pptx',
    s.fmtPptx,
    'document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ['pptx', 'pptm', 'potx'],
    'zip',
  ),
  odt: t('odt', s.fmtOdt, 'document', 'application/vnd.oasis.opendocument.text', ['odt'], 'zip'),
  ods: t(
    'ods',
    s.fmtOds,
    'document',
    'application/vnd.oasis.opendocument.spreadsheet',
    ['ods'],
    'zip',
  ),
  odp: t(
    'odp',
    s.fmtOdp,
    'document',
    'application/vnd.oasis.opendocument.presentation',
    ['odp'],
    'zip',
  ),
  odg: t(
    'odg',
    s.fmtOdg,
    'document',
    'application/vnd.oasis.opendocument.graphics',
    ['odg'],
    'zip',
  ),
  epub: t('epub', s.fmtEpub, 'document', 'application/epub+zip', ['epub'], 'zip'),
  jar: t('jar', s.fmtJar, 'archive', 'application/java-archive', ['jar', 'war', 'ear'], 'zip'),
  apk: t(
    'apk',
    s.fmtApk,
    'archive',
    'application/vnd.android.package-archive',
    ['apk', 'aab'],
    'zip',
  ),
  gzip: t('gzip', s.fmtGzip, 'archive', 'application/gzip', ['gz', 'tgz', 'gzip']),
  bzip2: t('bzip2', s.fmtBzip2, 'archive', 'application/x-bzip2', ['bz2', 'tbz2', 'tbz']),
  xz: t('xz', s.fmtXz, 'archive', 'application/x-xz', ['xz', 'txz']),
  zstd: t('zstd', s.fmtZstd, 'archive', 'application/zstd', ['zst', 'tzst']),
  lz4: t('lz4', s.fmtLz4, 'archive', 'application/x-lz4', ['lz4']),
  sevenzip: t('7z', s.fmtSevenzip, 'archive', 'application/x-7z-compressed', ['7z']),
  rar: t('rar', s.fmtRar, 'archive', 'application/vnd.rar', ['rar']),
  tar: t('tar', s.fmtTar, 'archive', 'application/x-tar', ['tar']),
  cab: t('cab', s.fmtCab, 'archive', 'application/vnd.ms-cab-compressed', ['cab']),
  deb: t('deb', s.fmtDeb, 'archive', 'application/vnd.debian.binary-package', ['deb', 'udeb']),
  ar: t('ar', s.fmtAr, 'archive', 'application/x-archive', ['a', 'ar', 'lib']),
  iso: t('iso', s.fmtIso, 'archive', 'application/x-iso9660-image', ['iso']),
  woff: t('woff', s.fmtWoff, 'font', 'font/woff', ['woff']),
  woff2: t('woff2', s.fmtWoff2, 'font', 'font/woff2', ['woff2']),
  ttf: t('ttf', s.fmtTtf, 'font', 'font/ttf', ['ttf', 'tte', 'dfont']),
  otf: t('otf', s.fmtOtf, 'font', 'font/otf', ['otf']),
  ttc: t('ttc', s.fmtTtc, 'font', 'font/collection', ['ttc', 'otc']),
  pe: t('pe', s.fmtPe, 'executable', 'application/vnd.microsoft.portable-executable', [
    'exe',
    'dll',
    'sys',
    'scr',
    'ocx',
    'cpl',
    'efi',
    'mui',
  ]),
  dos: t('dos', s.fmtDos, 'executable', 'application/x-msdownload', ['exe', 'com']),
  elf: t('elf', s.fmtElf, 'executable', 'application/x-elf', [
    'so',
    'o',
    'elf',
    'bin',
    'axf',
    'ko',
  ]),
  macho: t('macho', s.fmtMacho, 'executable', 'application/x-mach-binary', [
    'dylib',
    'bundle',
    'o',
  ]),
  machoFat: t('macho-fat', s.fmtMachoFat, 'executable', 'application/x-mach-binary', [
    'dylib',
    'bundle',
  ]),
  javaClass: t('class', s.fmtJavaClass, 'executable', 'application/java-vm', ['class']),
  wasm: t('wasm', s.fmtWasm, 'executable', 'application/wasm', ['wasm']),
  dex: t('dex', s.fmtDex, 'executable', 'application/vnd.android.dex', ['dex']),
  sqlite: t('sqlite', s.fmtSqlite, 'database', 'application/vnd.sqlite3', [
    'sqlite',
    'sqlite3',
    'db',
    'db3',
  ]),
  swf: t('swf', s.fmtSwf, 'data', 'application/x-shockwave-flash', ['swf']),
  pcap: t('pcap', s.fmtPcap, 'data', 'application/vnd.tcpdump.pcap', ['pcap', 'cap']),
  pcapng: t('pcapng', s.fmtPcapng, 'data', 'application/x-pcapng', ['pcapng']),
  textUtf8: t('text', s.fmtTextUtf8, 'text', 'text/plain', ['txt'], 'text'),
  textUtf8Bom: t('text-bom', s.fmtTextUtf8Bom, 'text', 'text/plain', ['txt'], 'text'),
  textUtf16: t('text-utf16', s.fmtTextUtf16, 'text', 'text/plain', ['txt'], 'text'),
  json: t(
    'json',
    s.fmtJson,
    'text',
    'application/json',
    ['json', 'geojson', 'jsonc', 'map', 'webmanifest'],
    'text',
  ),
  xml: t(
    'xml',
    s.fmtXml,
    'text',
    'application/xml',
    ['xml', 'xsd', 'xsl', 'xslt', 'rss', 'atom', 'plist', 'gpx', 'kml', 'xhtml', 'xlf', 'csproj'],
    'text',
  ),
  svg: t('svg', s.fmtSvg, 'image', 'image/svg+xml', ['svg'], 'text'),
  html: t('html', s.fmtHtml, 'text', 'text/html', ['html', 'htm', 'xhtml'], 'text'),
  script: t(
    'script',
    s.fmtScript,
    'text',
    'text/plain',
    ['sh', 'bash', 'zsh', 'py', 'pl', 'rb', 'js', 'mjs', 'ts', 'php', 'lua', 'r'],
    'text',
  ),
} as const satisfies Record<string, Detected>;

const ISO_BRANDS: Record<string, Detected> = {
  heic: TYPES.heic,
  heix: TYPES.heic,
  hevc: TYPES.heic,
  hevx: TYPES.heic,
  heim: TYPES.heic,
  heis: TYPES.heic,
  avif: TYPES.avif,
  avis: TYPES.avif,
  'qt  ': TYPES.mov,
  'M4A ': TYPES.m4a,
  'M4B ': TYPES.m4a,
  'M4P ': TYPES.m4a,
  'M4V ': TYPES.m4v,
  M4VH: TYPES.m4v,
  M4VP: TYPES.m4v,
  'crx ': TYPES.cr3,
};

function isoBmff(b: Uint8Array): Detected | null {
  if (!at(b, 4, 'ftyp')) return null;
  const boxSize = u32be(b, 0);
  const major = ascii(b, 8, 12);
  const known = ISO_BRANDS[major];
  if (known) return known;
  if (major.startsWith('3g')) return TYPES.threegp;
  const brands: string[] = [];
  for (let o = 16; o + 4 <= Math.min(boxSize, b.length, 256); o += 4)
    brands.push(ascii(b, o, o + 4));
  if (major === 'mif1' || major === 'msf1') {
    if (brands.includes('avif') || brands.includes('avis')) return TYPES.avif;
    if (brands.some((x) => x.startsWith('hei') || x.startsWith('hev'))) return TYPES.heic;
    return TYPES.heif;
  }
  if (brands.includes('M4A ')) return TYPES.m4a;
  return TYPES.mp4;
}

function zipSubtype(head: Uint8Array, tail: Uint8Array): Detected {
  // ODF and EPUB store an uncompressed "mimetype" entry first.
  if (at(head, 30, 'mimetype')) {
    const nameLength = u16le(head, 26);
    const extraLength = u16le(head, 28);
    const size = u32le(head, 18);
    const start = 30 + nameLength + extraLength;
    const value = ascii(head, start, start + Math.min(size, 100));
    if (value === 'application/epub+zip') return TYPES.epub;
    if (value === 'application/vnd.oasis.opendocument.text') return TYPES.odt;
    if (value === 'application/vnd.oasis.opendocument.spreadsheet') return TYPES.ods;
    if (value === 'application/vnd.oasis.opendocument.presentation') return TYPES.odp;
    if (value === 'application/vnd.oasis.opendocument.graphics') return TYPES.odg;
  }
  const has = (name: string) => indexOfBytes(head, name) >= 0 || indexOfBytes(tail, name) >= 0;
  if (has('[Content_Types].xml')) {
    if (has('word/')) return TYPES.docx;
    if (has('xl/')) return TYPES.xlsx;
    if (has('ppt/')) return TYPES.pptx;
  }
  if (has('AndroidManifest.xml') || has('classes.dex')) return TYPES.apk;
  if (has('META-INF/MANIFEST.MF')) return TYPES.jar;
  return TYPES.zip;
}

function mpegAudio(b: Uint8Array): Detected | null {
  if (b[0] !== 0xff || ((b[1] ?? 0) & 0xe0) !== 0xe0) return null;
  const version = ((b[1] ?? 0) >> 3) & 3;
  const layer = ((b[1] ?? 0) >> 1) & 3;
  if (layer === 0) return (b[1] ?? 0) & 0x10 ? TYPES.aac : null;
  if (version === 1) return null;
  const bitrate = (b[2] ?? 0) >> 4;
  const rate = ((b[2] ?? 0) >> 2) & 3;
  if (bitrate === 15 || rate === 3) return null;
  return layer === 1 ? TYPES.mp3 : TYPES.mpa;
}

function oggSubtype(b: Uint8Array): Detected {
  if (indexOfBytes(b.subarray(0, 128), 'OpusHead') >= 0) return TYPES.opus;
  if (indexOfBytes(b.subarray(0, 128), 'vorbis') >= 0) return TYPES.vorbis;
  if (indexOfBytes(b.subarray(0, 128), 'theora') >= 0) return TYPES.theora;
  return TYPES.ogg;
}

function peOrDos(b: Uint8Array): Detected {
  const peOffset = u32le(b, 0x3c);
  if (peOffset > 0 && at(b, peOffset, [0x50, 0x45, 0, 0])) return TYPES.pe;
  return TYPES.dos;
}

const RULES: Rule[] = [
  { test: (b) => at(b, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), type: TYPES.png },
  { test: (b) => at(b, 0, [0xff, 0xd8, 0xff]), type: TYPES.jpeg },
  { test: (b) => at(b, 0, 'GIF87a') || at(b, 0, 'GIF89a'), type: TYPES.gif },
  { test: (b) => at(b, 0, 'RIFF') && at(b, 8, 'WEBP'), type: TYPES.webp },
  { test: (b) => at(b, 0, 'RIFF') && at(b, 8, 'WAVE'), type: TYPES.wav },
  { test: (b) => at(b, 0, 'RIFF') && at(b, 8, 'AVI '), type: TYPES.avi },
  { test: (b) => at(b, 0, 'FORM') && (at(b, 8, 'AIFF') || at(b, 8, 'AIFC')), type: TYPES.aiff },
  {
    test: (b) => at(b, 0, 'BM') && b.length >= 26 && u32le(b, 14) >= 12 && u32le(b, 14) <= 124,
    type: TYPES.bmp,
  },
  {
    test: (b) => at(b, 0, [0x49, 0x49, 0x2a, 0x00]) || at(b, 0, [0x4d, 0x4d, 0x00, 0x2a]),
    type: TYPES.tiff,
  },
  { test: (b) => at(b, 0, [0, 0, 1, 0]) && b.length >= 6 && u16le(b, 4) > 0, type: TYPES.ico },
  { test: (b) => at(b, 0, [0, 0, 2, 0]) && b.length >= 6 && u16le(b, 4) > 0, type: TYPES.cur },
  { test: (b) => at(b, 0, 'icns'), type: TYPES.icns },
  { test: (b) => at(b, 0, '8BPS'), type: TYPES.psd },
  {
    test: (b) => at(b, 0, [0xff, 0x0a]) || at(b, 0, [0, 0, 0, 0x0c, 0x4a, 0x58, 0x4c, 0x20]),
    type: TYPES.jxl,
  },
  { test: (b) => at(b, 0, [0, 0, 0, 0x0c, 0x6a, 0x50, 0x20, 0x20]), type: TYPES.jp2 },
  { test: (b) => at(b, 0, [0x1a, 0x45, 0xdf, 0xa3]), type: TYPES.mkv },
  { test: (b) => at(b, 0, 'FLV') && b[3] === 1, type: TYPES.flv },
  { test: (b) => at(b, 0, [0, 0, 1, 0xba]), type: TYPES.mpegps },
  { test: (b) => at(b, 0, 'ID3'), type: TYPES.mp3 },
  { test: (b) => at(b, 0, 'fLaC'), type: TYPES.flac },
  { test: (b) => at(b, 0, 'OggS'), type: TYPES.ogg },
  { test: (b) => at(b, 0, 'MThd'), type: TYPES.midi },
  { test: (b) => at(b, 0, '%PDF-'), type: TYPES.pdf },
  { test: (b) => at(b, 0, '%!PS'), type: TYPES.postscript },
  { test: (b) => at(b, 0, '{\\rtf'), type: TYPES.rtf },
  { test: (b) => at(b, 0, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), type: TYPES.ole },
  {
    test: (b) =>
      at(b, 0, [0x50, 0x4b, 0x03, 0x04]) ||
      at(b, 0, [0x50, 0x4b, 0x05, 0x06]) ||
      at(b, 0, [0x50, 0x4b, 0x07, 0x08]),
    type: TYPES.zip,
  },
  { test: (b) => at(b, 0, [0x1f, 0x8b, 0x08]), type: TYPES.gzip },
  { test: (b) => at(b, 0, 'BZh') && (b[3] ?? 0) >= 0x31 && (b[3] ?? 0) <= 0x39, type: TYPES.bzip2 },
  { test: (b) => at(b, 0, [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00]), type: TYPES.xz },
  { test: (b) => at(b, 0, [0x28, 0xb5, 0x2f, 0xfd]), type: TYPES.zstd },
  { test: (b) => at(b, 0, [0x04, 0x22, 0x4d, 0x18]), type: TYPES.lz4 },
  { test: (b) => at(b, 0, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]), type: TYPES.sevenzip },
  { test: (b) => at(b, 0, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07]), type: TYPES.rar },
  { test: (b) => at(b, 0, 'MSCF') && at(b, 4, [0, 0, 0, 0]), type: TYPES.cab },
  { test: (b) => at(b, 0, '!<arch>\ndebian'), type: TYPES.deb },
  { test: (b) => at(b, 0, '!<arch>\n'), type: TYPES.ar },
  { test: (b) => at(b, 257, 'ustar'), type: TYPES.tar },
  { test: (b) => at(b, 0x8001, 'CD001'), type: TYPES.iso },
  { test: (b) => at(b, 0, 'wOFF'), type: TYPES.woff },
  { test: (b) => at(b, 0, 'wOF2'), type: TYPES.woff2 },
  { test: (b) => at(b, 0, [0, 1, 0, 0]) && b.length >= 12 && u16le(b, 4) !== 0, type: TYPES.ttf },
  // "true" also starts plain text (a CSV of booleans), so the table count after it must be plausible.
  {
    test: (b) => {
      const tables = ((b[4] ?? 0) << 8) | (b[5] ?? 0);
      return at(b, 0, 'true') && b.length >= 12 && tables > 0 && tables <= 512;
    },
    type: TYPES.ttf,
  },
  { test: (b) => at(b, 0, 'OTTO'), type: TYPES.otf },
  { test: (b) => at(b, 0, 'ttcf'), type: TYPES.ttc },
  { test: (b) => at(b, 0, [0x7f, 0x45, 0x4c, 0x46]), type: TYPES.elf },
  {
    test: (b) =>
      at(b, 0, [0xfe, 0xed, 0xfa, 0xce]) ||
      at(b, 0, [0xfe, 0xed, 0xfa, 0xcf]) ||
      at(b, 0, [0xce, 0xfa, 0xed, 0xfe]) ||
      at(b, 0, [0xcf, 0xfa, 0xed, 0xfe]),
    type: TYPES.macho,
  },
  // 0xCAFEBABE starts both Java classes and Mach-O universal binaries; a universal binary
  // holds a handful of architectures where a class file holds its version (45 or more).
  {
    test: (b) => at(b, 0, [0xca, 0xfe, 0xba, 0xbe]) && b.length >= 8 && u32be(b, 4) < 30,
    type: TYPES.machoFat,
  },
  { test: (b) => at(b, 0, [0xca, 0xfe, 0xba, 0xbe]) && b.length >= 8, type: TYPES.javaClass },
  { test: (b) => at(b, 0, [0x00, 0x61, 0x73, 0x6d]), type: TYPES.wasm },
  { test: (b) => at(b, 0, 'dex\n'), type: TYPES.dex },
  { test: (b) => at(b, 0, 'SQLite format 3\0'), type: TYPES.sqlite },
  {
    test: (b) =>
      (at(b, 0, 'FWS') || at(b, 0, 'CWS') || at(b, 0, 'ZWS')) &&
      (b[3] ?? 0) > 0 &&
      (b[3] ?? 0) < 50,
    type: TYPES.swf,
  },
  {
    test: (b) =>
      at(b, 0, [0xd4, 0xc3, 0xb2, 0xa1]) ||
      at(b, 0, [0xa1, 0xb2, 0xc3, 0xd4]) ||
      at(b, 0, [0x4d, 0x3c, 0xb2, 0xa1]) ||
      at(b, 0, [0xa1, 0xb2, 0x3c, 0x4d]),
    type: TYPES.pcap,
  },
  { test: (b) => at(b, 0, [0x0a, 0x0d, 0x0d, 0x0a]), type: TYPES.pcapng },
  { test: (b) => at(b, 0, 'MZ'), type: TYPES.dos },
];

const decoder = new TextDecoder('utf-8', { fatal: true });

function decodesAsUtf8(bytes: Uint8Array, complete: boolean): boolean {
  // A sample cut from a longer file may end inside a multi-byte character.
  const trims = complete ? [0] : [0, 1, 2, 3];
  for (const trim of trims) {
    try {
      decoder.decode(bytes.subarray(0, Math.max(0, bytes.length - trim)));
      return true;
    } catch {
      // try the next cut
    }
  }
  return false;
}

function looksLikeText(bytes: Uint8Array, complete: boolean): boolean {
  const sample = bytes.subarray(0, 8192);
  let control = 0;
  for (const byte of sample) {
    if (byte === 0) return false;
    if (
      byte < 0x20 &&
      byte !== 0x09 &&
      byte !== 0x0a &&
      byte !== 0x0d &&
      byte !== 0x0c &&
      byte !== 0x1b
    ) {
      control++;
    }
  }
  if (control > sample.length * 0.02) return false;
  return decodesAsUtf8(bytes, complete);
}

function textSubtype(bytes: Uint8Array, complete: boolean, bom: boolean): Detected {
  let text: string;
  try {
    // A complete file is decoded whole, so JSON longer than the sniffing window still parses.
    text = new TextDecoder('utf-8').decode(
      bytes.subarray(bom ? 3 : 0, complete ? bytes.length : 16384),
    );
  } catch {
    return TYPES.textUtf8;
  }
  const start = text.trimStart();
  const lower = start.slice(0, 512).toLowerCase();
  if (start.startsWith('#!')) return TYPES.script;
  if (lower.startsWith('<!doctype html') || lower.startsWith('<html')) return TYPES.html;
  if (
    lower.startsWith('<svg') ||
    (lower.startsWith('<?xml') && /<svg[\s>]/.test(text.slice(0, 4096)))
  ) {
    return TYPES.svg;
  }
  if (lower.startsWith('<?xml')) return TYPES.xml;
  if (complete && (start.startsWith('{') || start.startsWith('['))) {
    try {
      JSON.parse(text);
      return TYPES.json;
    } catch {
      // not JSON after all
    }
  }
  return bom ? TYPES.textUtf8Bom : TYPES.textUtf8;
}

/**
 * The format of a file from its first bytes. `tail` (the last bytes) helps
 * tell ZIP-based formats apart; `complete` says the head is the whole file.
 * Returns null when nothing matches.
 */
export function detectType(
  head: Uint8Array,
  tail: Uint8Array = new Uint8Array(0),
  complete = false,
): Detected | null {
  if (head.length === 0) return null;
  const iso = isoBmff(head);
  if (iso) return iso;
  for (const rule of RULES) {
    if (!rule.test(head)) continue;
    const type = rule.type;
    if (type === TYPES.zip) return zipSubtype(head, tail);
    if (type === TYPES.mkv) {
      return indexOfBytes(head.subarray(0, 64), 'webm') >= 0 ? TYPES.webm : TYPES.mkv;
    }
    if (type === TYPES.ogg) return oggSubtype(head);
    if (type === TYPES.dos) return peOrDos(head);
    if (type === TYPES.png && indexOfBytes(head.subarray(0, 4096), 'acTL') >= 0) return TYPES.apng;
    return type;
  }
  // A UTF-16 byte order mark would also pass as an MPEG audio frame header, so it goes first.
  if (at(head, 0, [0xff, 0xfe]) || at(head, 0, [0xfe, 0xff])) return TYPES.textUtf16;
  const audio = mpegAudio(head);
  if (audio) return audio;
  const bom = at(head, 0, [0xef, 0xbb, 0xbf]);
  if (bom || looksLikeText(head, complete)) return textSubtype(head, complete, bom);
  return null;
}

let binaryExts: Set<string> | null = null;

/** Every extension that belongs to a binary format in the table. */
export function knownBinaryExtensions(): Set<string> {
  if (!binaryExts) {
    binaryExts = new Set<string>();
    for (const type of Object.values(TYPES) as Detected[]) {
      if (type.family === 'text') continue;
      for (const ext of type.exts) binaryExts.add(ext);
    }
    for (const family of ['zip', 'ole', 'isobmff', 'riff', 'matroska', 'ogg'] as const) {
      for (const ext of FAMILY_EXTS[family]) binaryExts.add(ext);
    }
  }
  return binaryExts;
}

export type Verdict = 'match' | 'related' | 'mismatch' | 'unknown' | 'noExtension';

/** Whether a file's extension agrees with what its bytes say it is. */
export function compareExtension(ext: string, detected: Detected | null): Verdict {
  if (!detected) return 'unknown';
  if (!ext) return 'noExtension';
  const e = ext.toLowerCase();
  if (detected.exts.includes(e)) return 'match';
  if (detected.family === 'text') {
    if (knownBinaryExtensions().has(e)) return 'mismatch';
    const generic = detected.kind === 'text' && detected.mime === 'text/plain';
    // Plain text under any text extension is what it says; anything else may be a text format we do not test for.
    return generic && FAMILY_EXTS.text.includes(e) ? 'match' : 'related';
  }
  if (detected.family && FAMILY_EXTS[detected.family].includes(e)) return 'related';
  return 'mismatch';
}
