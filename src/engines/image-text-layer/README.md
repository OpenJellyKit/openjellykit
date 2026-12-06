# image-text-layer

Wrap, fit, place and draw text on a canvas, and lay out repeated stamps, for the tools that put
words or a logo on a picture (add text, captions, memes, watermarks). Decoding and encoding stay in
`@/engines/image-canvas`. Import from `@/engines/image-text-layer`.

Layout is pure and takes a `Measure` (`(text, fontSize) => width`), so it is tested with a fake
and runs anywhere; `canvasMeasure(style)` is the real one.

| Function                                                                 | Runs     | Does                                                                                                                                                      |
| ------------------------------------------------------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `graphemes(text)`                                                        | anywhere | User-perceived characters (`Intl.Segmenter`, code points as a fallback).                                                                                  |
| `wrapText(text, maxWidth, fontSize, measure)`                            | anywhere | Greedy word wrap. Keeps line breaks and blank lines, collapses spaces, breaks an over-long word between graphemes. Blank text gives `[]`.                 |
| `measureBlock(lines, fontSize, lineHeight, measure)`                     | anywhere | `{ lines, fontSize, lineHeight, width, height }` for lines already wrapped.                                                                               |
| `layoutText(text, maxWidth, fontSize, lineHeight, measure)`              | anywhere | `wrapText` then `measureBlock`.                                                                                                                           |
| `fitText(text, box, { minSize, maxSize, lineHeight }, measure)`          | anywhere | Largest whole-pixel size whose wrapped block fits `box`, by binary search. `fits: false` (at `minSize`) when nothing fits.                                |
| `placeBlock(area, block, anchor, margin)`                                | anywhere | Top-left of a block: anchor 0 is flush with the margin on the left/top, 1 on the right/bottom. `anchorOf(position)` maps the nine `POSITIONS`.            |
| `rotatedBounds(size, degrees)`                                           | anywhere | Bounding box of a turned rectangle.                                                                                                                       |
| `tileCenters(area, stamp, gap, degrees)`                                 | anywhere | Centres of a brick pattern of stamps covering the area, each turned about its own centre. `ToolError` past `MAX_TILES` (4,000).                           |
| `fontFor(size, style)`                                                   | anywhere | CSS `font` shorthand. `FONT_FAMILIES`: sans, serif, mono, display, handwriting, each a stack of fonts already on the device (nothing is bundled).         |
| `canvasMeasure(style)`                                                   | browser  | A `Measure` on one shared 1 × 1 canvas.                                                                                                                   |
| `drawTextLines(context, lines, box, fontSize, lineHeight, align, style)` | browser  | Fill, outline (outside the glyphs) and shadow (cast once). Below full `opacity` the block is drawn on its own layer so the outline does not show through. |
| `withRotation(context, center, degrees, draw)`                           | browser  | Runs `draw` with the origin at `center`, turned clockwise; restores the transform.                                                                        |

Lines are drawn with `textBaseline = 'middle'` at the centre of each line box (`fontSize ×
lineHeight`), which reads the same in Chromium, WebKit and Firefox.

Not here: dragging a box on the picture (no canvas overlay exists yet), font files (only system
fonts), rich text, and right-to-left paragraph reordering beyond what the browser does per line.
