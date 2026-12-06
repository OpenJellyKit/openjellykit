# image-output

What a batch image tool writes: which format, under which name, and at which quality to meet a
file-size target. Pure functions; the encoder is passed in, so all of it runs in Node, a worker or
the page. Decoding, drawing and encoding stay in `@/engines/image-canvas`. Import from
`@/engines/image-output`.

| Function                                          | Does                                                                                                                                                                                                        |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `keepFormatType(source, writable)`                | The type to write when keeping a file's format: JPEG, PNG, WebP, AVIF stay (WebP and AVIF only where `writable` lists them, else PNG); GIF, BMP, HEIC, TIFF, ICO and unknown become PNG.                    |
| `nearestFormatType(source, writable)`             | "Same as original" for a tool that makes files smaller: the source's format where written here; HEIC, TIFF and JPEG XL become JPEG; AVIF becomes WebP where that is written; otherwise as `keepFormatType`. |
| `resolveOutputType(choice, source, writable)`     | `choice` is `'same'` or `'jpeg' \| 'png' \| 'webp' \| 'avif'`. A named format the browser cannot write throws a `ToolError` naming it. Pass `writable` from `supportedEncodeTypes()`.                       |
| `outputName(inputName, type, suffix?)`            | `"Beach.HEIC"` as PNG is `"Beach.png"`, with suffix `-min` `"Beach-min.png"`; a blank name becomes `"image"`.                                                                                               |
| `capLongestSide(size, maxSide)`                   | Scales a size down so its longest side is at most `maxSide`, keeping proportions. 0 means no cap; never enlarges.                                                                                           |
| `searchQualityForBytes(encode, maxBytes, signal)` | Highest quality 1 to 100 whose output is at most `maxBytes`, by bisection (at most nine encodes). Returns `{ blob, quality, attempts }`. Throws a `ToolError` with the smallest size reached if none fits.  |

Render once, then call `searchQualityForBytes((q) => encodeCanvas(canvas, { type, quality: q }), …)`
so the search costs encodes only. Lossless PNG has no quality to search.
