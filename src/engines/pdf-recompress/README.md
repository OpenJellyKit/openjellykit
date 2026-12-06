# pdf-recompress

Makes PDFs smaller with pdf-lib's object model and the browser's own image codecs. Import it as
`@/engines/pdf-recompress`. pdf-lib and fflate load lazily, inside the functions that need them.
Everything runs in Node (the tests) and in a browser worker; pixel decoding and encoding are
injected, so nothing here touches a canvas except `browserCodec`, the codec a browser worker passes in.

| Export                                         | Does                                                                                                  |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `recompressPdf(bytes, options)`                | Passes 1 and 2 below. `{ bytes, report }`.                                                            |
| `openRecompressSession(bytes, options?)`       | Opens once for several rewrites at different settings; see "Sessions" below.                          |
| `pdfFromPageImages(pages, original, options?)` | Pass 3: a PDF of one JPEG per page (`{ width, height, jpeg }`, points). `{ bytes, report }`.          |
| `inspectPdf(bytes)`                            | `{ pageCount, signed }`, refusing encrypted and unreadable files as `recompressPdf` does.             |
| `reopenPageCount(bytes)`                       | Page count as pdf-lib reads it, or null. What the results are checked with.                           |
| `readJpegInfo(bytes)`                          | Size, precision, components, coding process and EXIF orientation of a JPEG, from its markers.         |
| `browserCodec`, `browserCodecAvailable()`      | The `ImageCodec` of the browser's own JPEG decoder and encoder, for a worker, and whether it can run. |
| `CANVAS_PIXEL_LIMIT`                           | 4096 x 4096, the largest canvas iPhones draw: the default ceiling for decoding and encoding an image. |
| Types                                          | `ImageCodec`, `RgbaImage`, `SkipReason`, `RecompressReport`, `FlattenReport`, `Outcome`, `PageImage`. |
| Session types                                  | `RecompressSession`, `SessionOptions`, `SessionResult`, `ImageWeights`, `PageImageWeight`.            |

## Guarantees

- **Never larger.** Both functions return the original bytes, untouched, when the rewrite is not
  smaller (`outcome: 'not-smaller'`) or when it does not reopen in pdf-lib with the same page count
  (`'check-failed'`). `report.rewrittenBytes` is always the measured size of the rewrite.
- **Measured, not estimated.** `report.images.bytesSaved` is the sum of old minus new stream
  lengths for the image (and soft mask) streams actually replaced. Anything else saved is the
  difference between the file sizes, which the caller can compute.
- **Encrypted PDFs are refused** with a `ToolError`, never rewritten (pdf-lib would write garbage).
- **No silent damage.** An image is replaced only when it is one of the safe kinds below, decodes
  to exactly the size its dictionary states, and the new stream is smaller. Anything else is left
  byte for byte and counted under a `SkipReason`.

## Pass 1: structure (lossless, always)

Loads with pdf-lib (object streams and cross-reference streams are unpacked on load), drops every
object nothing reachable from the trailer refers to (old revisions, orphans), and saves with
compressed object streams. Form field appearances are not regenerated and no producer is written.

Optional removals (`options.structure`), each off by default, each reported with a count:

| Option              | Removes                                                                               | Consequence the caller must state                                 |
| ------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `removeMetadata`    | The information dictionary and the catalog's XMP stream                               | Title, author, subject, keywords and dates are gone               |
| `removeThumbnails`  | `/Thumb` on pages                                                                     | None visible: readers draw their own thumbnails                   |
| `removeAttachments` | The EmbeddedFiles name tree, the catalog's `/AF`, file attachment annotations         | Attached files are gone (a PDF/A-3 file stops conforming)         |
| `removeJavaScript`  | Document scripts, and every `/A`, `/OpenAction`, `/AA` entry or `/Next` that runs one | Form calculations, validation and scripted buttons stop working   |
| `removePrivateData` | `/PieceInfo` everywhere                                                               | The authoring program's own re-editing data (Illustrator) is gone |
| `mergeDuplicates`   | All but one of each set of byte-identical streams (dictionary and data alike)         | None: every reference points to the copy kept                     |

## Pass 2: images (lossy, only with `options.images`)

Images are found from each page's resources, through form XObjects (cycle-safe) and annotation
appearances. The size each is painted at comes from a small scan of the content streams (`q`, `Q`,
`cm`, `Do`; strings, inline images and everything else skipped). Where a page's content cannot be
followed with certainty (a filter other than Flate, a malformed `cm`, a form that cannot be
decoded), the page's size stands in as the bound. An image used several times is processed once,
sized for its largest use; one never seen painted is re-encoded but not reduced.

Safe kinds, and only these: 8 bits per sample, `DeviceRGB`, `DeviceGray` or `ICCBased` with 1 or 3
components, stored as `DCTDecode` (baseline, extended or progressive, no EXIF rotation, size and
components matching the dictionary, no `ColorTransform`), `FlateDecode` (with or without PNG or
TIFF predictors matching the image) or unfiltered. Skipped and counted: stencil masks and images
used as another image's mask (`mask`); colour-key or explicit masks and premultiplied soft masks
(`masking`); `Decode` arrays (`decode-array`); other depths (`bit-depth`); Indexed, CMYK, Lab,
Separation, DeviceN and calibrated spaces (`colour-space`); JBIG2, JPX, CCITT, LZW, chains and
mismatched predictor parameters (`encoding`); more pixels than `maxDecodePixels` or a target above
`maxEncodePixels` (`too-large`); unusual JPEGs (`unusual-jpeg`); data that does not decode, or a
codec failure (`unreadable`); and results that are not smaller (`not-smaller`).

A kept image is reduced (area averaging) when it has more pixels than `dpi` needs at its largest
painted size, by at least 10%, then encoded as JPEG at `quality`. It keeps its reference and every
other dictionary entry. Canvases write three-component JPEGs, so a gray image becomes `DeviceRGB`
(an `ICCBased` gray profile is dropped with it; the pixels are unchanged). A soft mask used by that
image alone is reduced by the same factor and stored with Flate when that is smaller; otherwise it
is kept as it was, which PDF allows (a soft mask may differ in size from its image).

```ts
const { bytes, report } = await recompressPdf(data, {
  structure: { removeThumbnails: true, mergeDuplicates: true },
  images: { dpi: 150, quality: 0.72, codec },
  signal,
  onProgress: ({ stage, done, total }) => {},
});
```

`ImageCodec` is `{ decodeJpeg(bytes) → { width, height, data: RGBA }, encodeJpeg(rgba, quality) →
JPEG bytes }`. In a browser worker, pass `browserCodec` (`createImageBitmap` with
`colorSpaceConversion: 'none'` and an `OffscreenCanvas`) when `browserCodecAvailable()`. Either
may throw; the image is then left alone (`unreadable`).

## Pass 3: flatten (last resort, the caller renders)

`pdfFromPageImages` builds a PDF of page-sized JPEGs. Rendering belongs to the caller (pdf.js on a
canvas). Text stops being selectable or searchable, and links, form fields, bookmarks and
attachments are lost: the caller must say exactly that, and must never make it the default.

## Sessions: several settings, one parse

`openRecompressSession(bytes, { structure, signal, onProgress })` parses the file, scans its pages
and does pass 1 once. Each `session.run(images | null, { signal, onProgress })` then puts the
original images back, runs pass 2 at the settings given (or none), saves and checks, with the report
and the guarantees of `recompressPdf`: two runs at the same settings give the same bytes, and a run
gives exactly what `recompressPdf` would. Runs are sequential (a second one while one is running
throws), and a run cut short by its signal leaves the session usable. The document stays in memory
until the session is dropped. Encrypted and unreadable files are refused when it opens.

Every run, and the session itself (`originalWeights`, the file as given), reports where the image
data sits: per page, the stored length of every image stream the page carries (through its resources,
form XObjects and annotation appearances) plus its soft mask. Each image and mask is counted once, on
the first page that carries it, so the pages add up to `totalBytes`; `shared` counts the images that
more than one page carries. Streams merged by the structure pass count once in a run's weights but
as they were in `originalWeights`.

```ts
const session = await openRecompressSession(data, { structure: { mergeDuplicates: true } });
const clean = await session.run(null); // lossless only
const small = await session.run({ dpi: 96, quality: 0.5, codec }, { signal });
small.weights.pages[0]; // { images, bytes } of page 1 in the rewrite
```

## Cost

pdf-lib parses and writes on the calling thread, so run this in a worker. Progress is reported per
stage and per image; the signal is checked between stages and images. A content scan shares one
token budget per document, so a hostile file cannot make it slow.
