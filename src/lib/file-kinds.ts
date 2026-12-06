/**
 * The vocabulary a tool uses to say which files it takes and makes.
 *
 * One table of file kinds, and the tokens that select from it. `meta.ts`
 * declares `accepts` and `produces` in these tokens; validation checks them
 * against this table; the tool page turns them into the list a file input
 * understands. Framework-free and safe on the server.
 *
 * The table is large, so client code must not import it: a tool page gets the
 * resolved list as part of its runtime (see `ToolRuntime` in `@/ui`).
 */
import { s } from '@/strings/file-kinds';

export type FileFamily =
  | 'pdf'
  | 'image'
  | 'audio'
  | 'video'
  | 'text'
  | 'data'
  | 'sheet'
  | 'document'
  | 'slides'
  | 'ebook'
  | 'archive'
  | 'font'
  | 'code'
  | 'subtitle'
  | 'email'
  | 'model3d'
  | 'key'
  | 'binary';

export type FileKind = {
  /** MIME-like canonical id: 'image/heic', 'application/pdf'. */
  id: string;
  family: FileFamily;
  /** Short display name: "HEIC image", "Word document". */
  label: string;
  /** Extensions without dots; the first is the canonical one. */
  extensions: readonly string[];
  /** Other MIME strings browsers and systems report for it. */
  aliases?: readonly string[];
  /** Decodes as text. Drives the `textual` token. */
  textual?: boolean;
};

/**
 * What an `accepts` or `produces` list may contain:
 *
 *   'application/pdf'   one kind, by id
 *   'image/*'           every kind whose id starts with "image/"
 *   'image:raster'      every image kind except SVG (includes HEIC and TIFF)
 *   'textual'           any kind that decodes as text
 *   '*'                 any file at all
 */
export type AcceptToken = string;

const kind = (
  id: string,
  family: FileFamily,
  label: string,
  extensions: string[],
  extra: Pick<FileKind, 'aliases' | 'textual'> = {},
): FileKind => ({ id, family, label, extensions, ...extra });

const text = { textual: true } as const;

export const FILE_KINDS: readonly FileKind[] = [
  kind('application/pdf', 'pdf', s.pdfDocument, ['pdf'], { aliases: ['application/x-pdf'] }),

  kind('image/jpeg', 'image', s.jpegImage, ['jpg', 'jpeg', 'jfif'], { aliases: ['image/pjpeg'] }),
  kind('image/png', 'image', s.pngImage, ['png'], { aliases: ['image/x-png'] }),
  kind('image/gif', 'image', s.gifImage, ['gif']),
  kind('image/webp', 'image', s.webpImage, ['webp']),
  kind('image/avif', 'image', s.avifImage, ['avif']),
  kind('image/heic', 'image', s.heicImage, ['heic', 'heif'], {
    aliases: ['image/heif', 'image/heic-sequence', 'image/heif-sequence'],
  }),
  kind('image/tiff', 'image', s.tiffImage, ['tif', 'tiff']),
  kind('image/bmp', 'image', s.bmpImage, ['bmp'], { aliases: ['image/x-ms-bmp'] }),
  kind('image/x-icon', 'image', s.iconFile, ['ico'], { aliases: ['image/vnd.microsoft.icon'] }),
  kind('image/jxl', 'image', s.jpegXlImage, ['jxl']),
  kind('image/vnd.adobe.photoshop', 'image', s.photoshopDocument, ['psd']),
  kind('image/svg+xml', 'image', s.svgImage, ['svg'], text),

  kind('audio/mpeg', 'audio', s.mp3Audio, ['mp3'], { aliases: ['audio/mp3'] }),
  kind('audio/wav', 'audio', s.wavAudio, ['wav', 'wave'], {
    aliases: ['audio/x-wav', 'audio/wave', 'audio/vnd.wave'],
  }),
  kind('audio/mp4', 'audio', s.m4aAudio, ['m4a', 'm4b'], {
    aliases: ['audio/x-m4a', 'audio/m4a'],
  }),
  kind('audio/aac', 'audio', s.aacAudio, ['aac'], { aliases: ['audio/x-aac'] }),
  kind('audio/ogg', 'audio', s.oggAudio, ['ogg', 'oga'], { aliases: ['application/ogg'] }),
  kind('audio/opus', 'audio', s.opusAudio, ['opus']),
  kind('audio/flac', 'audio', s.flacAudio, ['flac'], { aliases: ['audio/x-flac'] }),
  kind('audio/webm', 'audio', s.webmAudio, ['weba']),
  kind('audio/aiff', 'audio', s.aiffAudio, ['aif', 'aiff'], { aliases: ['audio/x-aiff'] }),
  kind('audio/midi', 'audio', s.midiFile, ['mid', 'midi'], { aliases: ['audio/x-midi'] }),

  kind('video/mp4', 'video', s.mp4Video, ['mp4', 'm4v']),
  kind('video/quicktime', 'video', s.quicktimeVideo, ['mov']),
  kind('video/webm', 'video', s.webmVideo, ['webm']),
  kind('video/x-matroska', 'video', s.matroskaVideo, ['mkv']),
  kind('video/x-msvideo', 'video', s.aviVideo, ['avi'], { aliases: ['video/avi'] }),
  kind('video/mpeg', 'video', s.mpegVideo, ['mpg', 'mpeg']),
  kind('video/ogg', 'video', s.oggVideo, ['ogv']),
  kind('video/3gpp', 'video', '3GP video', ['3gp']),

  kind('text/plain', 'text', s.plainText, ['txt', 'text', 'log'], text),
  kind('text/markdown', 'text', s.markdown, ['md', 'markdown'], {
    aliases: ['text/x-markdown'],
    ...text,
  }),

  kind('text/html', 'code', 'HTML', ['html', 'htm'], text),
  kind('text/css', 'code', 'CSS', ['css'], text),
  kind('text/javascript', 'code', s.javascript, ['js', 'mjs', 'cjs'], {
    aliases: ['application/javascript', 'application/x-javascript'],
    ...text,
  }),
  kind('application/typescript', 'code', s.typescript, ['ts', 'tsx', 'mts', 'cts'], {
    aliases: ['text/typescript'],
    ...text,
  }),
  kind('text/x-python', 'code', s.python, ['py'], { aliases: ['text/x-python-script'], ...text }),
  kind('text/x-scss', 'code', s.sass, ['scss', 'sass'], text),
  kind('text/x-shellscript', 'code', s.shellScript, ['sh', 'bash', 'zsh'], {
    aliases: ['application/x-sh'],
    ...text,
  }),
  kind('application/sql', 'code', 'SQL', ['sql'], { aliases: ['application/x-sql'], ...text }),
  kind('application/graphql', 'code', s.graphql, ['graphql', 'gql'], text),
  kind('text/vnd.mermaid', 'code', s.mermaidDiagram, ['mmd', 'mermaid'], text),
  kind(
    'text/x-source',
    'code',
    s.sourceCode,
    ['c', 'h', 'cpp', 'hpp', 'cc', 'java', 'go', 'rs', 'rb', 'php', 'swift', 'kt', 'cs', 'lua'],
    text,
  ),

  kind('application/json', 'data', 'JSON', ['json'], { aliases: ['text/json'], ...text }),
  kind('application/json5', 'data', 'JSON5', ['json5', 'jsonc'], text),
  kind('application/x-ndjson', 'data', s.jsonLines, ['ndjson', 'jsonl'], {
    aliases: ['application/jsonl', 'application/x-jsonlines'],
    ...text,
  }),
  kind('application/geo+json', 'data', s.geojson, ['geojson'], text),
  kind('application/x-ipynb+json', 'data', s.jupyterNotebook, ['ipynb'], text),
  kind('application/xml', 'data', 'XML', ['xml'], { aliases: ['text/xml'], ...text }),
  kind('application/yaml', 'data', 'YAML', ['yaml', 'yml'], {
    aliases: ['text/yaml', 'text/x-yaml', 'application/x-yaml'],
    ...text,
  }),
  kind('application/toml', 'data', 'TOML', ['toml'], text),
  kind('text/x-ini', 'data', s.iniFile, ['ini', 'cfg', 'conf', 'properties'], text),
  kind('application/x-plist', 'data', s.propertyList, ['plist']),
  kind('text/csv', 'data', 'CSV', ['csv'], {
    aliases: ['application/csv', 'text/comma-separated-values'],
    ...text,
  }),
  kind('text/tab-separated-values', 'data', 'TSV', ['tsv', 'tab'], text),
  kind('text/calendar', 'data', s.calendarFile, ['ics', 'ical'], text),
  kind('text/vcard', 'data', s.contactCard, ['vcf', 'vcard'], {
    aliases: ['text/x-vcard'],
    ...text,
  }),
  kind('application/atom+xml', 'data', s.atomFeed, ['atom'], text),
  kind('application/rss+xml', 'data', s.rssFeed, ['rss'], text),
  kind('application/gpx+xml', 'data', s.gpxTrack, ['gpx'], text),
  kind('application/vnd.google-earth.kml+xml', 'data', s.kmlFile, ['kml'], text),
  kind('text/x-cube-lut', 'data', s.colorLookupTable, ['cube'], text),
  kind('application/vnd.apache.parquet', 'data', s.parquetFile, ['parquet']),
  kind('application/x-sqlite3', 'data', s.sqliteDatabase, ['sqlite', 'sqlite3', 'db'], {
    aliases: ['application/vnd.sqlite3'],
  }),

  kind(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'sheet',
    s.excelWorkbook,
    ['xlsx'],
  ),
  kind('application/vnd.ms-excel', 'sheet', s.excel972003Workbook, ['xls']),
  kind('application/vnd.oasis.opendocument.spreadsheet', 'sheet', s.opendocumentSpreadsheet, [
    'ods',
  ]),

  kind(
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'document',
    s.wordDocument,
    ['docx'],
  ),
  kind('application/msword', 'document', s.word972003Document, ['doc']),
  kind('application/vnd.oasis.opendocument.text', 'document', s.opendocumentText, ['odt']),
  kind('application/rtf', 'document', s.richText, ['rtf'], { aliases: ['text/rtf'] }),
  kind(
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'slides',
    s.powerpointPresentation,
    ['pptx'],
  ),
  kind('application/epub+zip', 'ebook', s.epubBook, ['epub']),

  kind('application/zip', 'archive', s.zipArchive, ['zip'], {
    aliases: ['application/x-zip-compressed', 'application/x-zip'],
  }),
  kind('application/gzip', 'archive', s.gzipFile, ['gz', 'tgz'], {
    aliases: ['application/x-gzip'],
  }),
  kind('application/x-tar', 'archive', s.tarArchive, ['tar']),
  kind('application/x-7z-compressed', 'archive', '7-Zip archive', ['7z']),
  kind('application/vnd.rar', 'archive', s.rarArchive, ['rar'], {
    aliases: ['application/x-rar-compressed', 'application/x-rar'],
  }),
  kind('application/x-bzip2', 'archive', s.bzip2File, ['bz2']),
  kind('application/x-xz', 'archive', s.xzFile, ['xz']),
  kind('application/zstd', 'archive', s.zstandardFile, ['zst']),
  kind('application/x-brotli', 'archive', s.brotliFile, ['br']),
  kind('application/java-archive', 'archive', s.javaArchive, ['jar']),
  kind('application/vnd.android.package-archive', 'archive', s.androidPackage, ['apk']),

  kind('font/ttf', 'font', s.truetypeFont, ['ttf'], {
    aliases: ['application/x-font-ttf', 'font/sfnt'],
  }),
  kind('font/otf', 'font', s.opentypeFont, ['otf'], {
    aliases: ['application/x-font-otf', 'application/vnd.ms-opentype'],
  }),
  kind('font/woff', 'font', s.woffFont, ['woff'], { aliases: ['application/font-woff'] }),
  kind('font/woff2', 'font', s.woff2Font, ['woff2'], { aliases: ['application/font-woff2'] }),

  kind('application/x-subrip', 'subtitle', s.subripSubtitles, ['srt'], text),
  kind('text/vtt', 'subtitle', s.webvttSubtitles, ['vtt'], text),
  kind('text/x-ssa', 'subtitle', s.substationSubtitles, ['ass', 'ssa'], text),

  kind('message/rfc822', 'email', s.emailMessage, ['eml'], text),
  kind('application/mbox', 'email', s.mailbox, ['mbox'], text),
  kind('application/vnd.ms-outlook', 'email', s.outlookMessage, ['msg']),

  kind('model/stl', 'model3d', s.stlModel, ['stl']),
  kind('model/obj', 'model3d', s.objModel, ['obj'], text),
  kind('model/gltf-binary', 'model3d', s.gltfBinaryModel, ['glb']),
  kind('model/gltf+json', 'model3d', s.gltfModel, ['gltf'], text),
  kind('model/ply', 'model3d', s.plyModel, ['ply']),

  kind('application/x-pem-file', 'key', s.pemFile, ['pem', 'key', 'csr'], text),
  kind('application/pkix-cert', 'key', s.certificate, ['cer', 'crt', 'der'], {
    aliases: ['application/x-x509-ca-cert'],
  }),
  kind('application/x-ssh-public-key', 'key', s.sshPublicKey, ['pub'], text),
  kind('application/pgp-keys', 'key', s.pgpKey, ['asc'], text),
  kind('application/pgp-encrypted', 'key', s.pgpMessage, ['pgp', 'gpg']),

  kind('application/x-encrypted-file', 'binary', s.encryptedFile, ['enc']),
  kind('application/x-bittorrent', 'binary', s.torrentFile, ['torrent']),
  kind('application/vnd.microsoft.portable-executable', 'binary', s.windowsProgram, ['exe', 'dll']),
  kind('application/x-elf', 'binary', s.elfBinary, ['elf', 'so']),
  kind('application/octet-stream', 'binary', s.unknownFile, []),
];

const BY_ID = new Map(FILE_KINDS.map((entry) => [entry.id, entry]));

export function kindById(id: string): FileKind | undefined {
  return BY_ID.get(id);
}

export function kindsForExtension(extension: string): FileKind[] {
  const wanted = extension.replace(/^\./, '').toLowerCase();
  return FILE_KINDS.filter((entry) => entry.extensions.includes(wanted));
}

const WILDCARD = /^([a-z]+)\/\*$/;

/** Whether a string is a token this table understands. */
export function isAcceptToken(token: string): boolean {
  if (token === '*' || token === 'textual' || token === 'image:raster') return true;
  const wildcard = WILDCARD.exec(token);
  if (wildcard) return FILE_KINDS.some((entry) => entry.id.startsWith(`${wildcard[1]}/`));
  return BY_ID.has(token);
}

export function matchesToken(token: AcceptToken, entry: FileKind): boolean {
  if (token === '*') return true;
  if (token === 'textual') return entry.textual === true;
  if (token === 'image:raster') {
    return entry.id.startsWith('image/') && entry.id !== 'image/svg+xml';
  }
  const wildcard = WILDCARD.exec(token);
  if (wildcard) return entry.id.startsWith(`${wildcard[1]}/`);
  return entry.id === token;
}

/** Every kind a token selects. `*` selects the whole table. */
export function kindsForToken(token: AcceptToken): FileKind[] {
  return FILE_KINDS.filter((entry) => matchesToken(token, entry));
}

/** Whether every kind `inner` selects is also selected by one of `outer`. */
export function tokensCover(outer: readonly AcceptToken[], inner: AcceptToken): boolean {
  if (outer.includes('*') || outer.includes(inner)) return true;
  if (inner === '*') return false;
  return kindsForToken(inner).every((entry) => outer.some((token) => matchesToken(token, entry)));
}

/**
 * The list a file input and `matchesAccept` understand: MIME types, wildcards
 * and dotted extensions. Extensions are always included, because some systems
 * report no type at all. An empty list means "any file".
 */
export function acceptList(tokens: readonly AcceptToken[]): string[] {
  if (tokens.includes('*')) return [];
  const out = new Set<string>();
  for (const token of tokens) {
    if (WILDCARD.test(token)) out.add(token);
    if (token === 'textual') out.add('text/*');
    for (const entry of kindsForToken(token)) {
      out.add(entry.id);
      for (const alias of entry.aliases ?? []) out.add(alias);
      for (const extension of entry.extensions) out.add(`.${extension}`);
    }
  }
  return [...out];
}

/** The same list as the value of an `<input accept>` attribute. */
export function acceptAttribute(tokens: readonly AcceptToken[]): string {
  return acceptList(tokens).join(',');
}

export const TOOL_INTENTS = [
  'convert',
  'compress',
  'edit',
  'organize',
  'extract',
  'inspect',
  'protect',
  'create',
] as const;

/** The group a tool is listed under when someone arrives holding a file. */
export type ToolIntent = (typeof TOOL_INTENTS)[number];

/** What a file can tell the site about itself before any tool opens it. */
export const FILE_SIGNALS = [
  // Change what is possible.
  'empty',
  'unknown',
  'mismatch',
  'encrypted',
  'undecodable',
  'scanned',
  // Size and count.
  'small',
  'large',
  'veryLarge',
  'manyPages',
  'manyRows',
  'short',
  // Shape.
  'animated',
  'static',
  'transparent',
  'multiPage',
  'landscape',
  'portrait',
  'panorama',
  'stereo',
  'screenshot',
  'photoOfDocument',
  // Contents.
  'hasExif',
  'hasGps',
  'hasForm',
  'hasOutline',
  'hasAttachments',
  'hasAnnotations',
  'svgHasScripts',
  'arrayOfObjects',
  'parseError',
  'parseWarnings',
  'semicolonDelimited',
  'containsUrls',
  'containsEmails',
  'containsTables',
  'looksOpenApi',
  'looksJwk',
  'looksDesignTokens',
  'looksBase64',
  'jsonWithComments',
  'containsQr',
  'looksKanbanExport',
  // Text encoding.
  'notUtf8',
  'hasBom',
  'crlf',
  // About the whole set.
  'fromFolder',
  'duplicateSizes',
  'checksumListPresent',
] as const;

export type FileSignal = (typeof FILE_SIGNALS)[number];

/** What pasted text can be recognised as. */
export const TEXT_SIGNALS = [
  'jwt',
  'url',
  'githubUrl',
  'json',
  'csv',
  'xml',
  'yaml',
  'markdown',
  'sql',
  'html',
  'base64',
  'hex',
  'percentEncoded',
  'cron',
  'color',
  'unixTimestamp',
  'userAgent',
  'pemCertificate',
  'sshPublicKey',
  'emailHeaders',
  'httpHeaders',
  'curlCommand',
  'dockerRun',
  'iban',
  'vatNumber',
  'cardNumber',
  'semver',
  'hashString',
  'regex',
  'idnDomain',
  'twoBlocks',
  'prose',
] as const;

export type TextSignal = (typeof TEXT_SIGNALS)[number];
