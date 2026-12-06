# ink-strokes

Hand-drawn strokes (pen, finger, mouse) turned into smooth filled ink of varying width, with an
undo history. Pure arithmetic, no DOM: the caller collects Pointer Events and paints or exports
the result. Every function returns new data and leaves its arguments as they were (`thinPoints`
returns a new list holding the point objects it kept).

A stroke is a list of points `{ x, y, pressure?, time }`: positions in the drawing's own units,
`time` in milliseconds, `pressure` 0 to 1 where the device gives one. A NaN or infinite value is
refused with a `ToolError` naming the point.

| Export                                                                            | What it does                                                                                                                                                                                                                      |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `strokeShape(points, style)`                                                      | The whole pipeline for one stroke: `{ outlines, bounds }`. Fill the outlines with the non-zero rule, each stroke on its own (a separate `<path>` or `fill()` per stroke).                                                         |
| `shapePath(shape, digits = 2)`                                                    | SVG path data for a shape: one closed sub-path per outline, quadratic curves through the midpoints of the outline, coordinates rounded to `digits` decimals. Works as `d` in SVG and in `new Path2D(d)`.                          |
| `inkBounds(shapes, margin = 0)`                                                   | The box around all the ink, grown by `margin`, for trimming an export; `null` when nothing is drawn.                                                                                                                              |
| `thinPoints(points, tolerance)`                                                   | Drops points closer than `tolerance` to the last one kept and exact repeats; keeps the first and the last point.                                                                                                                  |
| `hasRealPressure(points)`                                                         | True only when every point has a pressure and they vary. A mouse and most fingers report one constant value; that is not trusted.                                                                                                 |
| `pointWidths(points, style)`                                                      | The width at each point, from pressure when it is real and from speed when it is not (faster is thinner), between `thinnest × size` and `size`, changing by at most 0.6 per unit of length so the line never vanishes or blots.   |
| `smoothPoints(points, passes, maxShift)`                                          | 1-2-1 averaging of positions; the ends stay put and no point moves more than `maxShift`.                                                                                                                                          |
| `centerline(points, widths, spacing)`                                             | A centripetal Catmull-Rom curve through the points (no loops, no overshooting cusps), sampled about every `spacing` units, with interpolated widths.                                                                              |
| `strokeOutlines(samples)`                                                         | Closed outlines with round ends around the samples; one sample gives a round dot. Where the line turns more tightly than its half width it is cut into pieces that overlap at their round ends, so a sharp corner leaves no hole. |
| `outlinePath(outline, digits)`, `outlineBounds`                                   | The same as `shapePath` and `inkBounds` for bare outlines.                                                                                                                                                                        |
| `emptyHistory`, `addStroke`, `undo`, `redo`, `clearDrawing`, `canUndo`, `canRedo` | A frozen `{ past, present, future }` history of a drawing (a list of strokes). Clearing is a step that can be undone; 500 steps are kept.                                                                                         |

`StrokeStyle`: `size` (the widest line, required), `thinnest` (share of `size`, default 0.4),
`widthFrom` (`auto`, `pressure`, `speed` or `constant`), `fastSpeed` (units per millisecond at
which the line is thinnest, default 0.4 × size), `tolerance` (default 0.15 × size), `smoothing`
(passes, default 2) and `spacing` (default 0.5 × size). Smoothing never moves a point more than
0.35 × size, so the centre line passes within that distance of every point kept; where the line
is thinner than 0.7 × size a point can lie just outside the ink.

## Filling the ink

Every outline, of every stroke, dots included, is wound the same way, and none folds over itself
(the line is cut into pieces wherever it turns more tightly than its half width). So, with the
**non-zero** fill rule (the default of SVG, canvas and PDF's `f`):

- the outlines of one stroke, or of a whole drawing, filled as one path paint every point of the
  ink exactly once: no hole where a stroke crosses itself, doubles back or meets a dot, and no
  darker patch in a semi-transparent ink;
- strokes filled one by one (a `<path>` or `fill()` each, as the signature generator does)
  overlap like real ink: a semi-transparent ink is darker where two strokes cross;
- never use **even-odd**: it turns every overlap into a hole.

At a corner sharper than the spacing of the samples, the outer side is cut flat (a bevel), not
rounded.

## Collecting points (what `image/signature-generator` does)

- Pointer Events on one element with `touch-action: none` (that element only, so the page still
  scrolls elsewhere), `setPointerCapture` on `pointerdown`, every `getCoalescedEvents()` on
  `pointermove`, `event.timeStamp` as `time`.
- One pointer at a time: a second finger is ignored. `pointercancel` ends the stroke where it
  was, keeping its points; its own position is not taken.
- Do not take the pressure of `pointerup`: it is 0 by definition (nothing is pressed any more)
  and would make a mouse's constant 0.5 look like real pressure. Give the lifting point the
  pressure of the point before.

Used by `image/signature-generator` and `pdf/sign-pdf`.
