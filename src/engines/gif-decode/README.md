# gif-decode

Reads GIF87a and GIF89a files in plain TypeScript, with no browser decoder involved, so every
browser gets the same frames. Pure data in and out (no DOM): run it in a worker for anything large.
Import from `@/engines/gif-decode`.

| Function                        | Does                                                                                                                                                                                |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `readGif(bytes, options?)`      | The structure: size, palettes, loop count, plays, and each frame's placement, delay, disposal, transparency, interlacing and compressed data. Decompresses nothing, so it is cheap. |
| `frameIndices(frame)`           | One frame's palette indices in display order (LZW decoded, interlacing undone), and how many pixels the data really held.                                                           |
| `frameRgba(frame)`              | One frame on its own as RGBA, its own size: the raw sub-frame. Transparent where it is see-through, where an index has no palette colour, and where the data ran out.               |
| `composeGif(gif, { from, to })` | A generator of whole pictures as a viewer shows them, each a fresh `width × height` RGBA copy. Frames before `from` are still drawn, since later frames build on them.              |
| `shownDelayMs(ms)`              | The delay browsers really use: under 20 ms (including none) shows for 100 ms.                                                                                                       |
| `shownDurationMs(gif)`          | One play's length with that rule applied.                                                                                                                                           |

Composition follows the browsers: disposal 0 and 1 leave the frame, 2 clears its area to
transparent (not to the background colour, which no current browser paints), 3 restores what was
under it. A first frame larger than the logical screen grows the picture; parts of later frames
outside it are cut off. `plays` is 0 for forever, otherwise the loop count plus one, and 1 without
a loop block.

Hostile input ends in a `ToolError` or a capped result, never a hang or a huge allocation:

- not a GIF, a header cut short, no frames: `ToolError`.
- a picture or frame over `maxPixels` (default 4096 × 4096): `ToolError` before anything is
  allocated.
- more than `maxFrames` frames (default 5,000): the first ones, with `capped: true`.
- a file cut short, or a byte no block starts with: the frames before it (and the part of a frame
  that arrived), with `truncated: true`.
- an impossible LZW code: decoding of that frame stops there; a minimum code size outside 1 to 8:
  `ToolError` from `frameIndices`.

Work is bounded by the caller: `composeGif` touches `width × height` pixels per frame, so check
`frames.length × width × height` against a budget before composing a large file.
