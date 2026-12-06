# gif-encode

Encodes RGBA frames as an animated GIF. Pure data in and out (no DOM), so call it from a worker
for anything larger than a thumbnail. Import from `@/engines/gif-encode`.

| Function                                     | Does                                                                                                                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `encodeGif(frames, options, hooks?)`         | The GIF bytes. `frames` are `{ rgba, delayMs }`, all `width × height`. Loads gifenc on first use. `hooks.onProgress(fraction)` after each frame; `hooks.signal` is checked between frames. |
| `checkGif(frames, options)`                  | The validation `encodeGif` runs first: frame count, sizes, colors, delays, play count. Throws `ToolError`s with plain messages.                                                            |
| `ditherToPalette(rgba, w, h, palette, mode)` | Palette indices for one frame: `none`, `ordered` (4 × 4 Bayer) or `floyd-steinberg` (serpentine error diffusion).                                                                          |
| `nearestFinder(palette)`                     | A cached nearest-colour lookup.                                                                                                                                                            |
| `sharedSample(frames, pixelsPerFrame)`       | An even sample (at most a million pixels) across all frames, for one palette.                                                                                                              |
| `repeatField(plays)`                         | The play count as the GIF loop field: 0 forever, 1 once (no loop block), n plays.                                                                                                          |

Options: `width`, `height` (1 to 4096), `colors` (2 to 256), `dither`, `palette`
(`per-frame`: a table per frame, sharpest colour; `shared`: one global table, no flicker between
frames) and `plays` (0 forever). Delays are 20 ms to 655.35 s and are stored in hundredths of a
second, so they round to 10 ms; most browsers show anything under 20 ms as 100 ms, which is why
shorter delays are refused.

Frames are treated as opaque: alpha is ignored, so flatten transparent pictures onto a background
first (`renderToCanvas` from `@/engines/image-canvas` with `background`). Transparent GIFs, frame
offsets and disposal methods are not written. Quantisation and LZW come from `gifenc` (MIT).

## Still pictures with an exact palette

| Function                   | Does                                                                                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `encodeIndexedGif(image)`  | One still frame written with exactly the palette given: no quantising, no dithering, so every colour survives. For pixel art and icons. No loop block. |
| `checkIndexedImage(image)` | The validation `encodeIndexedGif` runs first: size, 1 to 256 palette entries of whole 0–255 channels, one index per pixel, every index in the palette. |

`image` is `{ width, height, indices, palette, transparentIndex? }`: `indices` holds one palette
index per pixel, row by row; `transparentIndex`, when given, is written as the see-through entry,
so this is the one way the engine writes a transparent GIF. Building the palette (and choosing
what to do with more than 256 colours) is the caller's job.

## Animations with exact palettes

| Function                                          | Does                                                                                                                                                             |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `encodeIndexedAnimation(frames, options, hooks?)` | An animated GIF whose frames already have their palettes, written exactly: no quantising, no dithering. Transparency, offsets, disposal and delays per frame.    |
| `checkIndexedAnimation(frames, options)`          | The validation it runs first: frame count, picture size, each frame as `checkIndexedImage` checks it, placement inside the picture, delay, disposal, play count. |

Each frame is an `IndexedImage` plus `delayMs` (20 ms to 655.35 s, stored in hundredths),
optional `left` and `top` (where its rectangle sits) and optional `dispose`: 0 or 1 leave the frame,
2 clears its rectangle to transparent, 3 puts back what was under it. Left out, `dispose` is 2 for a
frame with a `transparentIndex` (right for whole pictures with see-through parts) and 1 otherwise;
set it yourself for frames that cover only part of the picture. `options` are `plays` (0 forever,
1 once with no loop block, as `repeatField` writes it) and the picture's `width` and `height`
(default: the first frame's rectangle). The first frame's palette is the global table; a later
frame with the same palette uses it rather than carrying its own. `hooks` are those of `encodeGif`.
Composing pictures, choosing palettes and deciding which rectangle each frame covers is the
caller's job; read the result back with `readGif` and `composeGif` from `@/engines/gif-decode`.
