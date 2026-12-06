# ico-file

Writes and reads Windows icon (`.ico`) files. Pure bytes; runs anywhere (browser, worker, Node).
Import from `@/engines/ico-file`.

| Function                  | Does                                                                                                                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `writeIco(images)`        | Builds an icon file from `{ width, height, png }` entries (1 to 256 px a side, PNG bytes, at most `MAX_ICO_IMAGES`), sorted smallest first. 256 is stored as 0, per the format. |
| `readIcoDirectory(bytes)` | Lists the entries of any icon file: size, bit depth, whether the data is PNG or the older bitmap form, offset and length. Refuses a file that is not an icon or is truncated.   |
| `isPng(bytes)`            | Whether the bytes start with the PNG signature.                                                                                                                                 |

Images are stored as PNG, which every current browser and Windows since Vista read. The older
bitmap form (`BITMAPINFOHEADER` plus an AND mask) is read in the directory but not written.

To make the PNGs, draw each size with `renderToCanvas` and encode it with `encodeCanvas` from
`@/engines/image-canvas`, then pass the bytes here.

Errors are `ToolError`s: no images, too many, a size outside 1 to 256, the same size twice, data
that is not PNG, a file that is not an icon, an entry pointing past the end of the file.
