# Pre-installed libraries

These are already in `package.json` so tool pull requests do not need to touch `package.json` or
`pnpm-lock.yaml`. **Keep dependency changes out of tool PRs.** If a tool needs something that is
not here, see [Requesting a new dependency](#requesting-a-new-dependency); new dependencies are
added in a separate PR after passing the [licence rules](#licences).

Every library below was loaded in a real browser under the site's content security policy and
cross-origin policies, and all but four were also exercised with a real call. The "Import" column
is the exact form that was verified. The four that were only
confirmed to bundle and load (marked †) are `exifr`, `mammoth`, `@pdf-lib/fontkit` and `jsqr`
(`jsqr` is exercised in Node by the end-to-end tests, not yet in a browser).

The libraries that came before any tool used them (from `jsonpath-plus` on) are proved by a check
each in `e2e/dependencies/<name>.check.ts`: the import form in its "Import" cell and a real call
with a known answer. `e2e/dependencies.spec.ts` bundles every check for the browser with Vite,
which supplies Next.js's own browser copy of `buffer` and no other Node module, so a library that
needs one fails there. It serves the bundle on a page of the production build with its headers,
runs each check, and fails on a wrong answer, a content-security-policy violation or any request
that leaves the site. `scripts/dependencies.test.mjs` runs the checks that need no DOM in Node, the
way a tool's `logic.test.ts` would import the library. Adding a library means adding its check.

Rules for all of them:

- Import **lazily**, inside the async function that needs it (`await import('…')`), unless the note
  says otherwise. See "Heavy libraries" in [ADDING_A_TOOL.md](./ADDING_A_TOOL.md).
- Nothing here may fetch from the network at runtime. Where a library has a CDN default (worker
  URLs, wasm, fonts, language data), it must be given a same-origin path through a helper in
  `@/lib/vendor`.

## Documents and PDF

| Library              | For                                                                                    | Import (verified)                                                                     |
| -------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `pdf-lib`            | Create and modify PDFs: merge, split, rotate, stamp, fill forms, add pages and images. | `const { PDFDocument } = await import('pdf-lib')`                                     |
| `@pdf-lib/fontkit` † | Embedding custom fonts with pdf-lib.                                                   | `(await import('@pdf-lib/fontkit')).default`, then `pdf.registerFontkit(fontkit)`     |
| `pdfjs-dist`         | Read PDFs: render pages to canvas, extract text. **Use the helper.**                   | `import { openPdf } from '@/lib/vendor/pdfjs'`                                        |
| qpdf (wasm)          | Encrypt (AES-256) and decrypt PDFs, set and read permissions. **Use the helper.**      | `import { encrypt, runQpdf } from '@/lib/vendor/qpdf'`                                |
| `mammoth` †          | Word (.docx) to HTML. Sanitise the HTML before showing it.                             | `await import('mammoth/mammoth.browser')`                                             |
| `docx`               | Generate Word documents.                                                               | `const { Document, Packer, Paragraph } = await import('docx')`, `Packer.toBlob(doc)`  |
| `docx-preview`       | Render a Word document into the page, close to its layout. **Neutralise its links.**   | `const { renderAsync } = await import('docx-preview')`, with `renderAltChunks: false` |

`docx-preview` (about 54 KB gzipped) builds the document as elements in the page. Two things in a
document would otherwise reach the site's origin: an "alternative format chunk", which it shows as
an `<iframe srcdoc>` holding the document's own HTML and scripts, unless `renderAltChunks: false`
is passed, as a tool always does; and hyperlinks, whose targets it copies as they are,
`javascript:` included. After `renderAsync`, remove the `href` of every link that is not `https:`,
`http:` or `mailto:`, and give the rest `rel="noopener noreferrer"`. Its images and fonts come from
inside the file as `blob:` URLs.

Encrypted PDFs make `PDFDocument.load` throw; turn that into a `ToolError` naming the file (see
`pdf/merge-pdf/logic.ts`). For PDF previews, render with pdf.js rather than an `<iframe>`.

PDF encryption is never written by hand: protect, unlock, change-password and permissions tools
call qpdf through `@/lib/vendor/qpdf`. `@neslinesli93/qpdf-wasm` (ISC; qpdf 12.2.0 under
Apache-2.0, built with qpdf's own crypto code, with zlib and libjpeg-turbo) supplies the engine
files, copied to `public/vendor/qpdf/` at build time; do not import the package. The helper takes a
typed job, never qpdf arguments:

```ts
import { check, decrypt, encrypt, runQpdf } from '@/lib/vendor/qpdf';

// Protect: AES-256. The owner password must not be empty; permissions default to all allowed.
const locked = await runQpdf({
  args: encrypt({
    userPassword,
    ownerPassword,
    bits: 256,
    permissions: { printing: 'none', copying: false },
  }),
  input: file, // a Blob or Uint8Array; it is copied, yours is left alone
  signal,
  onProgress: (fraction) => progress(fraction),
});

// Unlock: the user or the owner password.
const unlocked = await runQpdf({ args: decrypt({ password }), input: file, signal });

// Inspect: encrypted or not, which password matched, the permissions. A file that needs a
// password and was given none gives { encrypted: true, passwordRequired: true }.
const report = await runQpdf({ args: check(), input: file, password });

// Change a password: open with the current one, encrypt with the new ones.
const changed = await runQpdf({ args: encrypt({ … }), input: file, password: current });
```

Each job runs in a worker of its own, one at a time, and the worker is ended afterwards, which
frees all of its memory; aborting the signal ends it at once. Expected failures are `ToolError`s:
a wrong password, a password needed but not given, a damaged file, the browser running out of
memory, passwords qpdf cannot store (over 127 bytes of UTF-8, or containing a NUL), and an owner
password equal to the user password while permissions are withheld (qpdf would write that file,
and its one password would lift every restriction). The engine
is about 1.4 MB on first use: set `flags.heavy`, and `needsWorker`. The proofs are
`src/lib/vendor/qpdf.test.ts` (the real engine in Node) and `e2e/dependencies/qpdf.check.ts` (the
helper in every browser, with pdf.js reading the result).

Three things about these libraries that are easy to find out the hard way:

- **pdf-lib's built-in fonts only cover Western European text.** `page.drawText` with
  `StandardFonts.Helvetica` (or any of the fourteen standard fonts) throws
  `WinAnsi cannot encode "ż"` for Polish, Cyrillic, Greek, Chinese, emoji and anything else outside
  Windows-1252. That is a plain `Error`, so a shell shows it as a bug. A tool that writes text a
  person typed (page numbers with a prefix, a watermark, a header, a text-to-PDF conversion) must
  either embed a Unicode font through `@pdf-lib/fontkit`, with the font coming from the shared font
  helper (see "Data and binary assets" in ADDING_A_TOOL.md), or check
  the text first and throw a `ToolError` that names the characters it cannot write. Test with
  non-Latin input.
- **`openPdf` cannot tell a wrong password from a missing one.** Both become "This PDF is password
  protected. Remove the password first, then try again." A tool that asks for a password and passes
  it on gets that same message when the password is wrong, which reads as nonsense. Check the
  password with qpdf first (`runQpdf({ args: check(), input, password })` says which), or say in
  the tool's own words that the password may be wrong.
- **`PDFDocument.load` and `save` are synchronous inside**, however they are awaited. A large PDF
  on the main thread freezes the page for seconds, and the Cancel button with it. Run pdf-lib in a
  worker (it works there).

## Images

| Library           | For                                                                                           | Import (verified)                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Canvas (built in) | Resize, crop, convert between PNG, JPEG and WebP (where written).                             | `decodeImage`, `renderScaled`, `canvasToBlob` from `@/lib/files`                          |
| `exifr` †         | Read EXIF, GPS and other photo metadata.                                                      | `(await import('exifr')).default.parse(file)`                                             |
| `gifenc`          | Encode GIFs (with palette quantisation).                                                      | `const { GIFEncoder, quantize, applyPalette } = await import('gifenc')`                   |
| `svgo`            | Optimise SVG.                                                                                 | `(await import('svgo/browser')).optimize(svg)` (the `/browser` entry is required)         |
| `tesseract.js`    | OCR, English model included. **Use the helper.**                                              | `import { createOcrWorker } from '@/lib/vendor/tesseract'`                                |
| `qrcode`          | QR encoding (matrix, canvas, SVG string).                                                     | `import { create } from 'qrcode'` (small; fine at the top of `logic.ts`)                  |
| `jsqr` †          | QR decoding from pixel data.                                                                  | `(await import('jsqr')).default(data, width, height)`                                     |
| `jsbarcode`       | 1D barcodes (Code 128, EAN, UPC…) into an SVG or canvas element.                              | `(await import('jsbarcode')).default(svgElement, text, { format: 'CODE128' })`            |
| `fast-png`        | PNG encode and decode beyond the canvas: palette (indexed), 16-bit, text chunks, APNG frames. | `const { encode, decode } = await import('fast-png')`                                     |
| `utif`            | Decode TIFF (most baseline and LZW/Deflate/PackBits files) and encode RGBA TIFF.              | `const { default: UTIF } = await import('utif')`, then `decode`, `decodeImage`, `toRGBA8` |
| `piexifjs`        | Read, write and remove EXIF in JPEG files.                                                    | `const { default: piexif } = await import('piexifjs')`                                    |
| libheif (wasm)    | Decode HEIF and HEIC images (the photos phones save) to RGBA. LGPL. **Use the helper.**       | `import { decodeHeif } from '@/lib/vendor/heif'`                                          |

Lazy chunks: `utif` about 32 KB gzipped, `fast-png` 13 KB, `piexifjs` 10 KB. All three allocate
`width × height × channels` for the pixels, whatever the file's size: compare the dimensions with
the tool's limits before decoding (for TIFF, `UTIF.decode` gives each image's `width` and `height`
before `decodeImage` reads its pixels; for PNG they are in the header at bytes 16 to 23).
`piexifjs` works on "binary strings" (one character per byte; convert with a loop, not
`TextDecoder`), throws on a JPEG without a start-of-scan segment, and throws `Error`s with English
messages on damaged EXIF: catch them and say in the tool's words that the metadata could not be
read. `fast-png` replaces `upng-js`, whose last release (2.1.0) writes PNG files with a truncated
end and cannot decode its own output; for palette reduction, quantise with `gifenc` and write the
indexed image with `fast-png`.

Redrawing an image on a canvas strips its metadata, which is usually what people want; say so in
the copy when it matters. Browsers can decode but not encode GIF, BMP and AVIF reliably; only Safari
decodes HEIC, so a tool that reads it uses `decodeHeif` in every browser.

HEIF and HEIC decoding is libheif 1.23.5 with the libde265 HEVC decoder, from `libheif-js` (both
under the GNU LGPL, see [the LGPL as separate files](#the-lgpl-as-separate-files)), served from
`public/vendor/heif/` and never imported:

```ts
import { decodeHeif, HEIF_MAX_PIXELS } from '@/lib/vendor/heif';

// Every top-level image, the primary first: { width, height, data, primary, alpha }.
const images = await decodeHeif(await file.arrayBuffer(), { signal });
const { width, height, data } = images[0]!;
context.putImageData(new ImageData(data, width, height), 0, 0);

// The primary alone, for a converter that makes one output per file.
const [photo] = await decodeHeif(bytes, { primaryOnly: true, signal });
```

The pixels are RGBA and upright: the file's rotation, mirroring and crop (`irot`, `imir`, `clap`)
are applied, and EXIF orientation must not be applied again. Thumbnails, depth maps and alpha planes
are not top-level images and are not returned (an image with alpha has it in `data`). At most
`HEIF_MAX_PIXELS` (8192 x 8192) pixels are decoded per call, all images together; a file over that
is refused before any is decoded, and `maxPixels` can lower the ceiling but not raise it. The build
decodes HEVC only, which is what HEIC is: a HEIF file coded with AV1 (that is, AVIF), JPEG 2000 or
anything else is refused with "This HEIF file uses a kind of image this decoder cannot read." The
other failures are `ToolError`s too: not a HEIF file, damaged, no images, out of memory. One job runs
at a time in a worker of its own, ended afterwards; aborting the signal ends it. The engine is about
1.5 MB on first use: set `flags.heavy` and `needsWorker`, and declare a file size limit in `meta.ts`
(the pixels take four bytes each on top of the file). The proofs are
`src/lib/vendor/heif-decode.test.ts` (the real engine in Node, on HEIC files made from known pixels
by `heif.test-helpers.ts`) and `e2e/dependencies/heif.check.ts` (the helper in every browser).

## Audio and video

| Library              | For                                                                                                        | Import (verified)                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `mp4box`             | Read MP4/MOV: tracks, codecs, durations, samples for WebCodecs.                                            | `const { createFile, MP4BoxBuffer } = await import('mp4box')`                                                 |
| `mp4-muxer`          | Write MP4 around chunks from `VideoEncoder`/`AudioEncoder`.                                                | `const { Muxer, ArrayBufferTarget } = await import('mp4-muxer')`                                              |
| `webm-muxer`         | Write WebM around chunks from `VideoEncoder`/`AudioEncoder`.                                               | `const { Muxer, ArrayBufferTarget } = await import('webm-muxer')`                                             |
| `music-metadata`     | Read tags, cover art, duration and format from MP3, FLAC, Ogg, MP4/M4A, WAV, AIFF, WMA, Matroska and more. | `const { parseBlob } = await import('music-metadata')`, then `parseBlob(file)`                                |
| `browser-id3-writer` | Write ID3v2.3 tags (title, artist, cover art, lyrics…) into MP3 files.                                     | `const { ID3Writer } = await import('browser-id3-writer')`, then `new ID3Writer(buffer).setFrame(…).addTag()` |
| LAME (wasm)          | Encode MP3 from samples. LGPL. **Use the helper.**                                                         | `import { encodeMp3 } from '@/lib/vendor/mp3'`                                                                |

Audio tools decode with the browser's own decoder through `@/engines/audio-buffer`, which also
writes WAV; video work goes through WebCodecs with the container libraries below. MP3 is the one
format the site encodes itself, with LAME; no other transcoding engine ships with the site.

MP3 encoding is LAME 3.100, compiled to one WebAssembly file by `wasm-media-encoders` 0.7.0 (LAME is
under the GNU LGPL, see [the LGPL as separate files](#the-lgpl-as-separate-files)). The file is
served from `public/vendor/mp3/`; the package is never imported, because its scripts carry the same
encoder inline:

```ts
import { encodeMp3, mp3Settings } from '@/lib/vendor/mp3';

const mp3 = await encodeMp3({
  channels: [buffer.getChannelData(0), buffer.getChannelData(1)], // one or two, -1 to 1
  sampleRate: buffer.sampleRate,
  bitrateKbps: 192, // constant bitrate; or quality: 0 (best) to 9 (smallest) for variable
  signal,
  onProgress: (fraction) => progress(fraction),
});
// What the file will be, to show beside the options: { sampleRate: 44100, bitrateKbps: 192 }.
const settings = mp3Settings({ sampleRate: buffer.sampleRate, bitrateKbps: 192 });
```

The result is a whole file: a tag frame ("Info" or "Xing", with LAME's extension) that gives players
the exact length and the encoder delay and padding to trim, then the audio, with no ID3 tag (add one
with `browser-id3-writer`). MP3 holds 8 to 48 kHz: other rates are resampled to the nearest (88.2 and
176.4 kHz to 44.1, other rates above 48 kHz to 48), and a bitrate the rate does not allow becomes the
nearest one it does (MPEG-2 rates, 16 to 24 kHz, stop at 160 kbps; MPEG-2.5, 8 to 12 kHz, at 64).
More than two channels is refused in words: mix down first. The samples go to the worker a block of
about 1.5 seconds at a time, two blocks ahead, so a long recording is never copied whole; the
caller's arrays are left as they were. Values outside -1 to 1 are clamped, and anything not a number
is silence. One job runs at a time in a worker of its own, ended afterwards; aborting the signal
ends it. The engine is about 130 KB on first use: set `needsWorker`. The proofs are
`src/lib/vendor/mp3-engine.test.ts` (the real encoder in Node: the frames hold exactly the samples
given, at every rate and mode), `mp3-format.test.ts` (frame headers and the tag) and
`e2e/dependencies/mp3.check.ts` (the helper in every browser, decoded back by the browser's own
decoder).

The three container libraries are for a WebCodecs engine; they neither decode nor encode. Lazy
chunks: `mp4box` about 49 KB gzipped, each muxer about 9 KB.

- `mp4box` 2.x takes `MP4BoxBuffer.fromArrayBuffer(bytes, fileStart)`, not a bare `ArrayBuffer`
  with a property set on it. Feed a large file in slices (`file.slice()` then `arrayBuffer()`),
  each with its offset, call `flush()` after the last, and read the movie in `onReady`; set
  `onError` too, or a damaged file never settles the promise.
- `mp4-muxer` and `webm-muxer` are marked deprecated on npm in favour of their author's successor,
  Mediabunny. Mediabunny is MPL-2.0, which the licence gate does not accept, so the muxers stay.
  They are complete for what they do, but no further fixes will come from upstream.
- `ArrayBufferTarget` and `fastStart: 'in-memory'` keep the whole output in memory; a tool declares
  `limits` that fit, or uses `StreamTarget` to write in pieces. With raw chunks
  (`addVideoChunkRaw`), VP9 needs `colorSpace` in the decoder config; chunks from `VideoEncoder`
  carry it already.

`music-metadata` loads about 26 KB gzipped, then the parser for the file's format (5 to 12 KB) as
it meets it. Give it the `File` (`parseBlob`) so it reads only what it needs; it rejects a file it
cannot identify with `CouldNotDetermineFileTypeError` or `UnsupportedFileTypeError`, which a tool
turns into its own words. Durations of variable-bit-rate MP3s without a header are estimates
unless `duration: true` is passed, which reads the whole file. `browser-id3-writer` (3 KB) writes
ID3v2.3 only and replaces any ID3v2 tag already there; `addTag()` returns the new file as an
`ArrayBuffer`.

For simple needs, prefer built-in browser APIs: `<audio>`/`<video>` metadata for duration,
`MediaRecorder` for recording, Web Audio for analysis.

## Developer and data formats

| Library           | For                                                                               | Import (verified)                                                                                                                                                                          |
| ----------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `prettier`        | Format JS, TS, CSS, HTML, Markdown, YAML, GraphQL.                                | `await import('prettier/standalone')` plus the parser plugins you need, e.g. `prettier/plugins/babel` **and** `prettier/plugins/estree` for JavaScript, `prettier/plugins/postcss` for CSS |
| `sql-formatter`   | Format SQL in many dialects.                                                      | `(await import('sql-formatter')).format(sql, { language })`                                                                                                                                |
| `terser`          | Minify JavaScript.                                                                | `(await (await import('terser')).minify(code)).code`                                                                                                                                       |
| `csso`            | Minify CSS.                                                                       | `(await import('csso')).minify(css).css`                                                                                                                                                   |
| `highlight.js`    | Syntax highlighting. Import the core and only the languages you need.             | `(await import('highlight.js/lib/core')).default` and `highlight.js/lib/languages/<name>`                                                                                                  |
| `js-yaml`         | YAML parse and dump.                                                              | `const { load, dump } = await import('js-yaml')`                                                                                                                                           |
| `smol-toml`       | TOML parse and stringify.                                                         | `const { parse, stringify } = await import('smol-toml')`                                                                                                                                   |
| `fast-xml-parser` | XML parse, build and validate.                                                    | `const { XMLParser, XMLBuilder, XMLValidator } = await import('fast-xml-parser')`                                                                                                          |
| `json5`           | Lenient JSON (comments, trailing commas).                                         | `(await import('json5')).default`                                                                                                                                                          |
| `papaparse`       | CSV parse and write, RFC 4180.                                                    | `(await import('papaparse')).default`                                                                                                                                                      |
| `xlsx` (SheetJS)  | Read and write Excel workbooks.                                                   | `const XLSX = await import('xlsx')`                                                                                                                                                        |
| `marked`          | Markdown to HTML. **Sanitise the result.**                                        | `(await import('marked')).marked.parse(text)`                                                                                                                                              |
| `turndown`        | HTML to Markdown.                                                                 | `new (await import('turndown')).default().turndown(html)`                                                                                                                                  |
| `diff`            | Text and array diffs, unified patches.                                            | `const { diffArrays, diffWordsWithSpace, createTwoFilesPatch } = await import('diff')`                                                                                                     |
| `uuid`            | UUID v1, v3, v5, v6, v7 and validation.                                           | `const { v7, validate } = await import('uuid')`                                                                                                                                            |
| `cronstrue`       | Explain a cron expression in words.                                               | `(await import('cronstrue')).default.toString(expr)`                                                                                                                                       |
| `cron-parser`     | Compute cron run times.                                                           | `(await import('cron-parser')).CronExpressionParser.parse(expr)`                                                                                                                           |
| `bowser`          | Parse user-agent strings: browser, engine, OS, device type.                       | `const { default: Bowser, parse } = await import('bowser')`, then `parse(ua)`; `Bowser.getParser(ua).satisfies({ chrome: '>=120' })` for version checks                                    |
| `jsonpath-plus`   | JSONPath queries over parsed JSON. **Always pass `eval: false`.**                 | `const { JSONPath } = await import('jsonpath-plus')`, then `JSONPath({ path, json, eval: false })`                                                                                         |
| `graphql`         | Parse, print and validate GraphQL documents and schemas.                          | `const { parse, print, buildSchema, validate } = await import('graphql')`                                                                                                                  |
| `sucrase`         | Strip TypeScript and Flow types, compile JSX, to JavaScript. Does not type-check. | `const { transform } = await import('sucrase')`, then `transform(code, { transforms: ['typescript'] }).code`                                                                               |
| `regexp-tree`     | Parse JavaScript regular expressions into a tree, print it back, optimise it.     | `const { default: regexpTree } = await import('regexp-tree')`                                                                                                                              |
| `htmlhint`        | Lint HTML against named rules.                                                    | `const { HTMLHint } = await import('htmlhint/dist/core/core.js')` (this path has the types)                                                                                                |
| `punycode`        | Internationalised domain names to and from `xn--` form.                           | `const { default: punycode } = await import('punycode/punycode.js')` (never bare `'punycode'`)                                                                                             |
| `hyparquet`       | Read Parquet files: schema, metadata, rows.                                       | `const { parquetMetadata, parquetReadObjects } = await import('hyparquet')`, with `{ file: arrayBuffer }`                                                                                  |
| `@tmcw/togeojson` | KML, GPX and TCX to GeoJSON. Needs `DOMParser`, so browser only.                  | `const { kml, gpx } = await import('@tmcw/togeojson')`, then `kml(new DOMParser().parseFromString(text, 'text/xml'))`                                                                      |

`highlight.js` returns HTML: render it with `<SafeHtml>`.

Lazy chunks: `graphql` about 68 KB gzipped, `sucrase` 50 KB, `regexp-tree` 32 KB, `htmlhint` 12
KB, `punycode` 2 KB.

- `graphql` recurses as it parses, so a deeply nested document throws a `RangeError` (ten thousand
  levels do it in Node). Pass `parse(text, { maxTokens })` with a limit the tool states,
  and catch both that and the `GraphQLError` with its `locations`.
- `sucrase` only removes types; a TypeScript error is not reported. Its output is code: mark it
  with the `code` tag. It never runs what it compiles.
- `htmlhint` messages are English sentences. Show the rule's name from the tool's strings, keyed by
  `message.rule.id`, with the line and column, rather than the library's text.
- A bare `'punycode'` is Node's own deprecated module under Vitest, not the package; the
  `punycode/punycode.js` path is the package everywhere. Converting a whole URL needs no library:
  `new URL(text).hostname` is already in `xn--` form.

`hyparquet` (23 KB gzipped) reads uncompressed and Snappy-compressed columns only. Pass
`compressors: { GZIP: (input) => gunzipSync(input) }` with `gunzipSync` from `fflate` to read GZIP
too; a file using ZSTD, Brotli or LZ4 fails, and the tool says which codec it met. A Parquet file
can be far larger than what it holds once decoded: read `parquetMetadata` first, check `num_rows`
and the columns against the tool's limits, and read only the rows and columns shown (`rowStart`,
`rowEnd`, `columns`). `@tmcw/togeojson` (6 KB) reads what the parser gives it; parse with
`DOMParser` and check for a `parsererror` element before converting.

`jsonpath-plus` evaluates the script parts of a path, filters `[?(…)]` and expressions `[(…)]`, as
JavaScript unless told not to: its default (`eval: 'safe'`) is a small interpreter in a browser but
Node's `vm` under Vitest, and `'native'` is plain `eval`. A tool passes `eval: false` on every call,
so that a person's path never runs as code anywhere. Such a path then throws
`Eval [?(expr)] prevented in JSONPath expression.` (or `Eval [(expr)] …`); catch it and say in the
tool's own words that filters and expressions are not supported. Pass `wrap: true` when the tool
needs an array back whatever the path matched.

`xlsx` (SheetJS) is not published to the npm registry in a current version, so it is installed from
the publisher's own tarball, a copy of which is committed as `vendor/xlsx-0.20.3.tgz`. See
[The xlsx tarball](#the-xlsx-tarball).

`bowser` (MIT) replaced `ua-parser-js`, whose 2.x line is AGPL-3.0 and may not be used here. Do
not reintroduce it under any version range. `e2e/licenses.spec.ts` imports bowser's ES module on a
page served with the production headers and parses a user-agent string, so a release that needed
`eval` or anything else the content security policy forbids would fail there.

## Code editor

| Library                                                                                       | For                                                                            | Import (verified)                                                                        |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `codemirror` with `@codemirror/state`, `view`, `commands`                                     | An editor with line numbers, history, brackets, folding and keyboard access.   | `const { EditorView, basicSetup } = await import('codemirror')`                          |
| `@codemirror/language`, `search`, `autocomplete`, `lint`                                      | Syntax trees, find and replace, completion, diagnostics in the gutter.         | `const { linter, forceLinting } = await import('@codemirror/lint')` (and so on, by name) |
| `@codemirror/lang-javascript`, `-html`, `-css`, `-json`, `-markdown`, `-sql`, `-xml`, `-yaml` | Syntax for those languages; `javascript({ typescript: true })` for TypeScript. | `const { javascript } = await import('@codemirror/lang-javascript')`                     |

The editor is heavy, so a tool loads it when someone is about to type, not as the page mounts:
`basicSetup` with the view is about 134 KB gzipped (`minimalSetup` about 99 KB), and a language
adds about 11 KB (JSON), 15 KB (XML), 18 KB (YAML), 22 KB (CSS, SQL), 46 KB (JavaScript and
TypeScript), 70 KB (HTML, which brings JavaScript and CSS) or 86 KB (Markdown, which can highlight
code in many languages). Imports that run on mount count against the page's budget in the
end-to-end weight check, and this one would break it: show a `<textarea>` holding the same text
first and replace it on focus, keeping the text, the selection and the label.

- Give the editor an accessible name: `EditorView.contentAttributes.of({ 'aria-label': … })` with
  the label from the tool's strings. Its words (search panel, lint messages) are English unless
  given `EditorState.phrases` from the strings table.
- `basicSetup` leaves Tab alone, so Tab moves focus on as it does everywhere else. A tool that adds
  `indentWithTab` (from `@codemirror/commands`) must tell people the way out, which the editor
  keeps: Escape, then Tab within two seconds, or Ctrl-M (Shift-Alt-M on a Mac) to turn tab-focus
  mode on and off.
- The editor adds its styles at run time, which the content security policy allows
  (`style-src 'unsafe-inline'`); style it with `EditorView.theme` using the site's tokens
  (`var(--…)`), so it follows the light and dark themes.
- Read the text with `view.state.doc.toString()`, change it with `view.dispatch`, and call
  `view.destroy()` when the component unmounts.

## Text, numbers and time

| Library                        | For                                                                                                          | Import (verified)                                                                                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `date-fns`                     | Date arithmetic and formatting.                                                                              | `const { format, differenceInDays } = await import('date-fns')`                                                                                                     |
| `decimal.js`                   | Exact decimal arithmetic for money and precise calculators.                                                  | `(await import('decimal.js')).default`                                                                                                                              |
| `mathjs`                       | Safe expression evaluation, units, matrices. Never `eval`.                                                   | `(await import('mathjs')).evaluate(expr)`                                                                                                                           |
| `simple-statistics`            | Descriptive statistics, regression, quantiles, distributions, tests.                                         | `const ss = await import('simple-statistics')`, then `ss.mean(data)`                                                                                                |
| `d3-cloud`                     | Word-cloud layout (2.x: a class, no d3 needed); the tool draws the words.                                    | `const { default: CloudLayout } = await import('d3-cloud')`, then `new CloudLayout().canvas(() => document.createElement('canvas'))`                                |
| `culori`                       | Color parsing and conversion across spaces, contrast, gamut mapping.                                         | `culori/fn` for functions, colour spaces by name from `culori/css` (`import { rgb } from 'culori/css'`); never bare `'culori'`, about 4 KB more                     |
| `Intl` (built in)              | Number, date, list and plural formatting; `Intl.Segmenter` for words and graphemes.                          | n/a                                                                                                                                                                 |
| `figlet`                       | FIGlet text banners. **Load the font yourself.**                                                             | `const { default: figlet } = await import('figlet')` and `(await import('figlet/importable-fonts/Standard.js')).default`, then `figlet.parseFont('Standard', font)` |
| `unicode-emoji-json`           | Emoji names, groups, slugs and versions (Emoji 17.0).                                                        | `(await import('unicode-emoji-json/data-by-emoji.json')).default` (30 KB gzipped); `data-ordered-emoji.json` for order alone (5 KB)                                 |
| `unicode-character-properties` | General category, script and script extensions, block, age, East Asian width of a code point (Unicode 18.0). | `const { getProperties, getBlock } = await import('unicode-character-properties')`                                                                                  |
| `unicode-character-name`       | Character names and formal aliases, and finding a character by its name (Unicode 18.0).                      | `const { getName, getAliases, fromName } = await import('unicode-character-name')`                                                                                  |

`figlet` fetches a font it has not been given from a `fonts/` folder on the site, which does not
exist: always `parseFont` the font from `figlet/importable-fonts/<Name>.js` first (about 6 KB
gzipped each, the library 7 KB). The package's MIT licence covers its code; its several hundred
fonts were drawn by many people, and each font's credit and terms are in its header comment, which
`figlet.metadata(name)` returns. A tool offers only fonts whose header allows them to be passed on,
and shows that credit next to the font.

`simple-statistics` (11 KB gzipped) computes quantiles, quartiles included, by linear
interpolation between the sorted values (the method spreadsheets call `QUARTILE.INC`, R's type
7); a tool that shows them says which method it used. `standardDeviation` and `variance` are the
population figures, `sampleStandardDeviation` and `sampleVariance` divide by n − 1. `d3-cloud`
(6 KB) places words one at a time with `getSprite` and `place`, which returns `null` for a word
that does not fit: say how many were left out. Pass `random` a seeded generator to get the same
cloud for the same input.

**Unicode character data comes in two lazy chunks.** `unicode-character-properties` is every
property table in one module, about 16 KB gzipped (50 KB minified); import it alone when the tool
shows properties. `unicode-character-name` holds every character name and is about 165 KB gzipped
(380 KB minified): import it only in the function that shows or searches names, so the page does
not wait for it, and keep the module once loaded. A dynamic import keeps the whole module, so there
is no smaller slice of either to ask for. Both state their Unicode version as `VERSION`; a
character from a later version is unassigned in their tables (`Cn`, no name) until they are
upgraded, and a tool says so in words rather than showing blanks. Scripts come as ISO 15924 codes (`Latn`,
`Zyyy` for Common, `Zinh` for Inherited); `new Intl.DisplayNames([locale], { type: 'script' })`
turns most into words. The tables are derived from the Unicode Character Database, under the
Unicode License v3, which `/licenses/` states beside both packages.

## Security and cryptography

| Library                                               | For                                                                                                  | Import (verified)                                                                                                     |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Web Crypto (built in)                                 | Random values, SHA-1/256/384/512, HMAC, AES-GCM, PBKDF2, RSA, ECDSA.                                 | `crypto.getRandomValues`, `crypto.subtle`                                                                             |
| `@noble/hashes`                                       | Streaming hashes and those Web Crypto lacks: MD5, SHA-3, BLAKE2/3, RIPEMD-160, scrypt, Argon2.       | `import { sha256 } from '@noble/hashes/sha2.js'` (note the `.js`; also `legacy.js`, `sha3.js`, `blake3.js`…)          |
| `@noble/ciphers`                                      | AES-GCM/CTR/CBC, ChaCha20-Poly1305, synchronous.                                                     | `const { gcm } = await import('@noble/ciphers/aes.js')`                                                               |
| `jose`                                                | Sign, verify, encrypt and decrypt JWT/JWS/JWE; JWK handling.                                         | `const { SignJWT, jwtVerify, decodeJwt } = await import('jose')`                                                      |
| `bcryptjs`                                            | bcrypt hashing and comparison.                                                                       | `(await import('bcryptjs')).default` (use the async methods or a worker above cost 10)                                |
| `@zxcvbn-ts/core` + `language-common` + `language-en` | Password strength estimation.                                                                        | See `security/password-generator/strength.ts` (v4 API: `new ZxcvbnFactory(options).check(pw)`)                        |
| `otpauth`                                             | TOTP and HOTP generation and `otpauth://` URIs.                                                      | `new (await import('otpauth')).TOTP({ secret }).generate()`                                                           |
| `dompurify`                                           | HTML sanitising. **Use the helper.**                                                                 | `<SafeHtml>` from `@/ui`, or `sanitizeHtml` from `@/lib/sanitize`                                                     |
| `hash-wasm`                                           | Fast hashes in WebAssembly (BLAKE3, xxHash, SHA families, CRC32) and Argon2, bcrypt, scrypt, PBKDF2. | `import { argon2id, argon2Verify } from 'hash-wasm'` at the top of a worker module                                    |
| `pkijs` with `asn1js`                                 | X.509 certificates, CSRs, CRLs, PKCS#7/CMS and PKCS#12 on Web Crypto; ASN.1 DER/BER.                 | `const pkijs = await import('pkijs')`, `const asn1js = await import('asn1js')`, then `pkijs.Certificate.fromBER(der)` |

`hash-wasm` compiles WebAssembly that is embedded in its scripts, which the content security policy
allows (`'wasm-unsafe-eval'`); it fetches nothing. Every function is async. Import the functions
by name at the top of the module that uses them, and make that module a worker (`@/lib/worker`):
Argon2 with real memory settings blocks for seconds, and named imports keep the chunk to what is
used (Argon2 about 12 KB gzipped, BLAKE3 about 10 KB), where `await import('hash-wasm')` keeps all
of it (79 KB). Argon2's `memorySize` is in KiB; a tool caps it (and `iterations`) at what a phone can
hold, in `limits` or the field's maximum, and says so.

`pkijs` (about 97 KB gzipped with `asn1js`, which is 24 KB alone) uses the browser's Web Crypto,
so it signs and verifies only with the algorithms the browser has: RSA, ECDSA on P-256, P-384 and
P-521, and in current browsers Ed25519. Parsing needs no key. A PEM file is base64 between
`-----BEGIN …-----` lines: decode it to DER first. `fromBER` throws on malformed input; catch it
and say the file is not a certificate the tool can read. A certificate viewer shows what the
certificate says, and does not claim it is trusted: checking a chain needs the roots, which the
site does not have.

## Files and archives

| Library               | For                                                                           | Import (verified)                                                                                  |
| --------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `fflate`              | Zip, unzip, gzip, deflate. Fast, with async variants that use workers.        | `const { zip, unzip, gzipSync } = await import('fflate')`                                          |
| `comlink`             | Typed calls into Web Workers. **Use the helper.**                             | `createWorkerClient` / `exposeWorker` from `@/lib/worker`                                          |
| `@zip.js/zip.js`      | Zip and unzip with AES encryption, ZIP64 and streaming, which `fflate` lacks. | `const { ZipReader, ZipWriter, BlobReader, BlobWriter } = await import('@zip.js/zip.js')`          |
| `@kenjiuno/msgreader` | Read Outlook `.msg` files: headers, body, attachments.                        | See below: its default export needs care.                                                          |
| `postal-mime`         | Parse `.eml` (RFC 5322 / MIME) messages: headers, text, HTML, attachments.    | `const { default: PostalMime } = await import('postal-mime')`, then `await PostalMime.parse(text)` |

`@zip.js/zip.js` (about 95 KB gzipped) compresses in Web Workers that it starts from `blob:` URLs,
which the content security policy allows; `configure({ useWebWorkers: false })` keeps it on the
page. Prefer `fflate` (above) unless the tool needs what only zip.js does: encrypted entries
(`password`, with `encryptionStrength: 3` for AES-256), archives over 4 GB, or reading entry by
entry without holding the archive in memory. A wrong password rejects `getData` (and Firefox also logs
it on the console); catch it and say so. The sizes an archive declares are not checked before an entry is read (see zip.js's own
README): compare `entry.uncompressedSize` with the tool's limits first.

`postal-mime` (31 KB) returns the message's HTML as the sender wrote it: show it only through
`<SafeHtml>`, and never load its remote images. `@kenjiuno/msgreader` (about 170 KB, most of it the
character-set tables of `iconv-lite`, which it needs for older messages) is CommonJS marked as an
ES module, and bundlers disagree about what its default export is. Import it like this:

```ts
const { default: loaded } = await import('@kenjiuno/msgreader');
const MsgReader = (loaded as unknown as { default?: typeof loaded }).default ?? loaded;
const data = new MsgReader(arrayBuffer).getFileData(); // data.error is set for a file it cannot read
```

For zipping results, `zipFiles` and `downloadZip` in `@/lib/download` are usually all you need.

**Zips are built in memory, in the classic format.** `zipFiles` reads every file into memory,
`fflate` builds the archive as one more buffer, and the download wraps it again: the peak is about
three times the total size. `fflate` does not write ZIP64, so an archive over 4 GB, or with more
than 65,535 entries, cannot be made at all. A tool that zips declares `limits.maxTotalBytes` (and
`maxFiles`) well inside those figures; see `files/zip-maker/meta.ts`. When reading a zip, do not
trust the sizes in its headers: they are what the archive claims, not what it contains.

## UI

| Library        | For                                                                    |
| -------------- | ---------------------------------------------------------------------- |
| `lucide-react` | Icons. Import each by name; mark decorative ones `aria-hidden="true"`. |
| `geist`        | The site's typefaces, self-hosted. Tools do not import this.           |

There is deliberately no component library, chart library or state manager. Use `@/ui`. Shared
components with a job of their own (charts, a data grid, a page thumbnail grid) are built centrally
under `src/ui/<area>/`; ask what exists before drawing your own. The page thumbnail grid exists:
`@/ui/pdf-pages` (docs/SHELLS.md, "UI areas"). Until a chart area exists, a
simple chart is SVG drawn directly, with the figures also available as a table.

## Not for tools

| Library             | For                                                                                                                                                                                                |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@vercel/analytics` | Page-view counting in the site chrome, production builds only. Tools never import or call it.                                                                                                      |
| `@sentry/browser`   | Error reports, production builds only, bundled on its own and loaded only after an uncaught error (`src/site/error-reporter.ts`, the one file lint lets import it). Tools never import or call it. |

## Not installed (known gaps)

Open an issue if a tool you are building needs one of these; keep dependency changes out of tool PRs.

- AVIF and JPEG XL encoding (wasm codecs), and HEIF in any coding other than HEVC.
- Multi-format barcode _reading_ (only QR decoding is available).
- OCR languages other than English.
- PGP and SSH key tooling (X.509 is `pkijs`, above).
- A charting library (charts are the site's own SVG).
- PDF rendering of arbitrary HTML (pdf-lib draws text and shapes; it does not lay out HTML).
- Heavy engines that need a hosting decision first: SQLite (`sql.js`), DuckDB, Three.js, Mermaid,
  the TypeScript compiler, Sass, quicktype, Brotli and Zstandard in wasm, `libarchive.js`, ONNX
  Runtime, MediaPipe, Transformers.js, Pyodide, ESLint, Swagger UI, epub.js, spell-check
  dictionaries.

Looked at and left out, for reasons other than their licence:

- `suncalc` (2.1.4 and 1.9.0): its `package.json` has no `license` field, so the gate refuses it,
  although its repository's licence file is BSD-2-Clause. Recording that correction is a
  maintainer decision (`LICENSE_CORRECTIONS` in `scripts/licenses/policy.mjs`).
- `tokml` (0.4.0, 2016): depends on `rw`, which reads and writes files with Node's `fs`, and on
  `minimist` 0.1.0, which has published prototype-pollution advisories. Writing KML is a few lines
  of XML with the site's own escaping.
- `upng-js` (2.1.0): see `fast-png` under Images.
- `mediabunny`: MPL-2.0; see the muxers under Audio and video.
- `@unicode/unicode-18.0.0` for names: its names table needs Node's `zlib` and `Buffer`; see
  `unicode-character-name`.

Not installable, because of their licences (see below): `ua-parser-js` 2.x (AGPL-3.0), `mupdf`
(AGPL-3.0), `device-detector-js` (LGPL-3.0, and a library a tool would import, so bundled). If a
tool seems to need one of these, report that instead of looking for a way round it.

## Licences

Everything in `dependencies`, and everything those packages bring with them, can end up in a
visitor's browser. Two things follow, and both are automatic.

**The site credits what it ships.** `/licenses/` lists every one of those packages with its exact
version and licence and links to its full licence and notice texts, plus the engines under
`/vendor/`, the fonts and the icons. The page and the texts are generated from the installed tree
before every build (`scripts/generate-licenses.mjs`), so there is nothing to maintain by hand and
nothing to remember when a library is first used by a tool.

**The site only ships permissive licences.** `pnpm licenses:check` runs in `pnpm check` and in every
build, and fails when any package in that tree, direct or transitive, has a licence that is not on
the allow-list.

| Licence of the package                                                                                     | What happens                                                                                       |
| ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| MIT, MIT-0, ISC, 0BSD, BSD-2-Clause, BSD-3-Clause, Apache-2.0, Zlib, BlueOak-1.0.0, Unlicense, CC0-1.0     | Passes.                                                                                            |
| Python-2.0, PSF-2.0, CC-BY-4.0 (data), OFL-1.1 (fonts)                                                     | Passes.                                                                                            |
| A choice that includes one of the above, such as `MPL-2.0 OR Apache-2.0`                                   | Passes; the permissive option is the one used, and the page says so.                               |
| LGPL                                                                                                       | Fails, unless it is a named exception in the one form allowed for it: a separate file (below).     |
| GPL, AGPL, MPL, EPL, CDDL, SSPL, Creative Commons ShareAlike or NonCommercial, anything "source available" | Fails, unless it is one of the named exceptions below.                                             |
| No licence, `UNLICENSED`, `SEE LICENSE IN ...`, or a `license` field that is not an SPDX expression        | Fails. If the package really is permissive, a maintainer records the correction with its evidence. |

The lists live in one file, `scripts/licenses/policy.mjs`, with the reasoning beside each entry.

### Copyleft exceptions

A copyleft component may ship only as a named entry in `COPYLEFT_EXCEPTIONS` in that file. Each
entry is for one exact version, says why, and requires the component to be served as separate files
under `/vendor/` with its licence text and source references beside it, never bundled into the
site's own scripts. Adding or changing an entry is a maintainer decision. Today there are three:

| Component                                                              | Licence                                    | Where                                                                             |
| ---------------------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------- |
| Liberation Sans 1.07.4, inside `pdfjs-dist`                            | GPL-2.0 with the Liberation font exception | Four font files in `/vendor/pdfjs/standard_fonts/`, fetched by pdf.js when needed |
| LAME 3.100, inside `wasm-media-encoders` 0.7.0                         | LGPL-2.0-or-later                          | `/vendor/mp3/mp3.wasm`, loaded by `@/lib/vendor/mp3` in a worker                  |
| `libheif-js` 1.23.5: libheif 1.23.5 and libde265 1.0.15, decoding only | LGPL-3.0                                   | `/vendor/heif/libheif.js` and `libheif.wasm`, loaded by `@/lib/vendor/heif`       |

### The LGPL as separate files

Project policy allows the GNU LGPL in one form only (`SEPARATE_FILE` in `scripts/licenses/policy.mjs`):
the library is served from the site's own origin as its own, unmodified file, and the site's code
loads that file by its URL at run time, in a worker. It is never compiled into the site's own
scripts. Each such library is still a named entry in `COPYLEFT_EXCEPTIONS`, for one exact version,
with `form: 'separate-file'` and the condition "Served as a separate unmodified file; never imported
into a bundle." word for word. Nothing else changed: GPL, AGPL and MPL are refused in this form as in
any other, and an LGPL package that a tool would import, and so bundle, is refused.

Machines hold every such entry to the rule:

- **The gate** (`pnpm licenses:check`) refuses an LGPL exception without the form, the form for any
  licence but the LGPL, a reworded condition, and an entry that does not name its served files, its
  copyright notices or, for a library inside a permissive package, that package.
- **A test** (`scripts/licenses/licenses.test.mjs`, "imports in src/") fails if any file under `src/`
  imports the package, or the permissive package a library comes in. The helpers reach the files
  only by URL, in a worker.
- **The build** (`scripts/licenses/separate-files.mjs`, part of `pnpm build`) fails if any
  of a library's code is found in the export outside `/vendor/`: runs of the served file's own bytes,
  the same runs in base64 (how a script inlines WebAssembly), or messages its script prints
  (`bundleMarkers`).
- **The page**: `/licenses/` has a section for these libraries, generated from the records. For each
  it shows the version, the licence, the copyright notice and the upstream file it was read from,
  the source repository and tag, the licence texts served beside it (the LGPL, and the GPL that
  version 3 builds on), the served files with their SHA-256, the record of how they were built, and
  that each file is the unmodified library loaded by its address at run time, so that a build with
  the same interface can take its place.

What that rests on: LGPL-3.0 section 4 lets a work that uses the library be conveyed on other terms
when it gives notice that the library is used and is under the LGPL, comes with the LGPL and GPL
texts, uses "a suitable shared library mechanism" (one that uses the library at run time and works
with a modified, interface-compatible version), and does not restrict modifying the library or
reverse engineering to debug such changes. Conveying the library itself as object code (GPL-3.0
section 6(d), which LGPL-3.0 includes) allows its source to be on another server, provided clear
directions next to the object code say where (each folder's `SOURCE.txt`, and the page) and it stays
available. LAME is under the LGPL version 2 "or any later version"; the site conveys it under version
3, whose texts are beside it, because version 2 asks for the source to be offered from the same
place as the object code. The site does not host the sources itself, so it relies on the upstream
repositories staying available; mirroring them is up to each deployment operator.

### What the gate looks at, and what it does not

- It follows `dependencies`, installed `optionalDependencies` and required `peerDependencies` from
  the root `package.json` through `node_modules`. `devDependencies` are build and test tools and
  are not included, except those whose output ships, named in `SHIPPED_DEV_DEPENDENCIES` in
  `scripts/licenses/policy.mjs`: today only `tailwindcss`, whose base styles and generated classes
  are in every page's stylesheet. A test stops code and stylesheets under `src/` (`import`,
  `@import`, `@plugin`, `@config`, `@reference`, `url()`) from reaching any other devDependency.
- A native binary for one platform (the compiler next runs while building, the image library it
  can use on a server) is left out, because a browser cannot load it and which one is installed
  depends on the machine. That applies only to a package reached as an optional dependency, not
  built for WebAssembly, and named with its exact licence in `NATIVE_BINARIES` in
  `scripts/licenses/policy.mjs`. Its own dependencies are still checked, `pnpm licenses:check`
  prints the names and licences of those left out, and any other package that declares a
  platform, a direct dependency above all, is checked and listed like the rest.
- It reads the `license` field of each package. It cannot see code that was copied into a package
  from somewhere else. For the engines, which are exactly that, the contents are recorded by hand
  in `third-party/engines.json`, and the gate also scans every licence file placed under
  `public/vendor/` for the text of a copyleft licence. The copies of other projects that `next`
  puts into the pages (its own React, Node polyfills, legacy-browser polyfills) are recorded in
  `third-party/bundled.json` for one exact version of `next`, so upgrading `next` means checking
  that record again; an end-to-end test fails when the built scripts contain one that is not
  listed.

## Requesting a new dependency

For tool authors. Keep dependency changes out of tool PRs; here is how to request one:

1. Check that nothing already installed does the job, including the browser's own APIs.
2. Look at the candidate's `package.json` on the registry: the `license` field, its size, when it
   was last published, and what it depends on. A package whose licence passes the table above, with
   few dependencies, is the easy case.
3. If the licence does not pass, look for another package before opening an issue. Exceptions are
   rare and require maintainer review.
4. Open an issue (or a separate dependency PR) with:
   - the package name and the exact version you looked at;
   - its `license` field, word for word;
   - what the tool needs it for, and why nothing installed will do;
   - whether it needs runtime files (wasm, workers, models, fonts), which have to be self-hosted.
5. Once merged to `main`, rebase your tool PR onto `main` to pick it up.

Never work around a missing dependency by pasting a library's code, a font or a data file into your
tool folder. That bypasses both the licence gate and the credits page.

## Updating or adding a dependency (maintainers)

1. `pnpm add <pkg>` in a dedicated dependency PR, separate from tool PRs. If the code will run in a
   browser it goes under `dependencies`, even when only one tool uses it.
2. Run `pnpm licenses:check`. If it fails, read the message: it names the package (often one you did not
   ask for, several levels down), its licence and the options. Do not add to `COPYLEFT_EXCEPTIONS`
   or `PERMISSIVE_LICENSES` to make it pass; that requires maintainer review.
3. Check the lockfile diff. Every entry must have an `integrity` hash and a registry `tarball`
   address (a test checks both). A dependency installed from a URL or a git repository has neither
   a reliable hash nor a place in `pnpm audit`; vendor its tarball the way `xlsx` is.
4. If it ships runtime assets (wasm, workers, data), add them to `ASSETS` in
   `scripts/copy-vendor.mjs`, describe the package in `third-party/engines.json` (its licence, the
   commit it was built from and what is compiled into it; `third-party/README.md` has the steps),
   expose the URLs in `src/lib/vendor/urls.ts`, and wrap loading in a helper under
   `src/lib/vendor/`. Then run `pnpm vendor --update` and commit `vendor-manifest.json`. A new
   folder under `public/vendor/` also needs a rule in `scripts/lib/engines.mjs` saying which of its
   files make it usable offline; the build fails without one.
5. If two packages must stay in step (like `tesseract.js` and `tesseract.js-core`), add the pair to
   `PAIRS` in `scripts/copy-vendor.mjs` so a mismatch fails the build. npm's `latest` tag does not
   guarantee compatibility.
6. Prove it in a browser under the production headers (`pnpm build && pnpm serve`), then list it
   here with the import form you verified.

Upgrading a package that is served from `public/vendor/` changes the bytes of an engine. The build
then stops with "The engine files in node_modules do not match vendor-manifest.json" and lists the
files. Check that the list is what the upgrade should have changed, bring the package's record in
`third-party/engines.json` up to date, run `pnpm vendor --update` and commit the manifest with the
upgrade. If you did not upgrade anything, do not update the manifest: reinstall instead.

### The xlsx tarball

SheetJS publishes current versions only on its own server, not on the npm registry. Depending on
that address directly meant every install downloaded whatever the server returned that day, with no
hash in the lockfile to compare it with. Instead:

- The tarball is committed as `vendor/xlsx-0.20.3.tgz` and `package.json` depends on
  `file:vendor/xlsx-0.20.3.tgz`. Installing needs no third-party server.
- pnpm records its SHA-512 in `pnpm-lock.yaml` and refuses to install a file that does not match.
- A test recomputes the hash of the committed file and compares it with the lockfile and with the
  value recorded when the file was first downloaded from `cdn.sheetjs.com`.
- `lockfileIncludeTarballUrl: true` in `pnpm-workspace.yaml` must stay. Without it pnpm 11.0.0
  leaves the tarball's location out of the lockfile, and a machine with an empty package store
  (a fresh CI runner or host build) fails to install. A test checks the lockfile entry.

To upgrade: download the new tarball from <https://cdn.sheetjs.com/>, replace the file in
`vendor/`, change the path in `package.json`, run `pnpm install`, and update the version and hash
in `scripts/licenses/licenses.test.mjs`. Review the diff of the lockfile entry: the new hash is
what every later install will be held to. `pnpm audit` does not cover a package that is not from
the registry, so read the SheetJS release notes (<https://git.sheetjs.com/sheetjs/sheetjs>) for
security fixes when you upgrade.
