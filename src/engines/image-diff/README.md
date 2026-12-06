# image-diff

Which pixels of two same-sized RGBA pictures differ, by how much, and a map that shows where. Pure
and synchronous: run it in a worker for anything larger than a thumbnail. Getting the pixels
(decode, draw at one size, `getImageData`) is the caller's job, with `@/engines/image-canvas`.
Import from `@/engines/image-diff`. Meant for image comparison and, later, rendered PDF pages.

| Function                                   | Does                                                                                                                                                                                                 |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pixelDelta(a, aIndex, b, bIndex)`         | 0 to 255: the largest channel difference with both pixels composited over white, or the alpha difference if larger. Transparent pixels of different colours count as the same.                       |
| `diffPixels(a, b, width, height, options)` | `changed` (over `tolerance`, default 0), `total`, `maxDelta`, `meanDelta`, `bounds` of the changes (or null), and `map`: RGBA with changed pixels in `CHANGED_RGB` and the rest a faint grey of `a`. |

`onProgress(fraction)` is called every 64 rows. A `ToolError` is thrown for sizes under one pixel,
data whose length is not `width × height × 4`, or a tolerance outside 0 to 255.

The map marks change by colour only. A page showing it must also state the figures in words.
