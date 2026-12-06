# pdf-page-raster

Draws the pages of a PDF as images and writes them back as a new PDF: flattened copies, grayscale
copies, inverted or recolored copies for reading at night. Import it as `@/engines/pdf-page-raster`.
pdf.js loads through `@/lib/vendor/pdfjs` and pdf-lib loads lazily, both on first use.

| Export                                 | Does                                                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `rasterizePdf(bytes, options)`         | Browser only. Every page drawn with pdf.js, optionally recolored, stored as JPEG or gray, in a new PDF. |
| `createRasterPdf()`                    | A writer: `addPage(width, height, image)` one page at a time, then `save()`. Runs anywhere (tests too). |
| `rasterSize(width, height, dpi, max?)` | Pixel size of a page at a DPI, reduced to fit the canvas ceiling (and says so). Pure.                   |
| `checkDpi(dpi)`, `MIN_DPI`, `MAX_DPI`  | 36 to 600 DPI, or a `ToolError`.                                                                        |
| `CANVAS_PIXEL_LIMIT`                   | 4096 × 4096 pixels: the largest canvas iPhones draw, and the default ceiling for every browser.         |
| `grayscalePixels`, `grayPlane`         | RGBA to gray in place, or to a one-byte-a-pixel plane. ITU-R BT.601 weights, exact in fixed point.      |
| `invertPixels`                         | RGBA negative in place; alpha untouched.                                                                |
| `recolorPixels(rgba, paper, ink)`      | Each pixel's gray mapped onto a two-color scale: white becomes `paper`, black becomes `ink`.            |
| `parseHexColor(text)`, `lumaOf(color)` | `#rrggbb` to `{ r, g, b }`; the gray of a color.                                                        |

```ts
const { bytes, reducedPages, lowestDpi } = await rasterizePdf(data, {
  dpi: 150,
  encoding: { kind: 'jpeg', quality: 80 }, // or { kind: 'gray' }
  pixels: invertPixels, // optional, in place, after drawing
  signal,
  onProgress: (event) => {}, // loading, page n of m, saving
});
```

## Guarantees and limits

- **Each output page is the size the input page is displayed at** (its crop box, turned by its
  rotation), filled edge to edge by one image. Pages are never rotated in the output.
- **Nothing survives but pixels**: text stops being selectable or searchable, and links, form
  fields, bookmarks, attachments, layers and metadata are gone. A tool must say so.
- **Gray output is DeviceGray** (8 bits, Flate, lossless), so printers use black ink only. JPEG
  output is three-component, as browsers encode it.
- **The canvas ceiling is the iPhone's** (16.7 million pixels a page) in every browser, so the same
  file gives the same result everywhere. A page that would exceed it at the asked DPI is drawn at
  the highest DPI that fits; `reducedPages` and `lowestDpi` report it.
- Pages are drawn one at a time and their pixels released before the next, so memory does not grow
  with the page count beyond the encoded output.
- Password-protected files are refused by the pdf.js loader with its own message.

## Cost

Drawing needs a canvas, so it runs on the page's thread between pages; pdf.js parses in its own
worker. The signal is checked before and after each page.
