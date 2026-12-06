# page-marks

Rectangles a person places on a PDF page as it is shown: a signature, a date, a redaction box.
Import it as `@/engines/page-marks`. Pure arithmetic: no DOM and no PDF library, so it runs in a
unit test, a worker and the page alike. `@/ui/pdf-stage` is its interface; `pdf/sign-pdf` and
`pdf/redact-pdf` use both.

A `Mark` is `{ x, y, width, height }` in **fractions of the shown page**: the top-left corner
measured from the top left of the page, y growing downwards, after the page's `/Rotate`. Fractions
are true at any zoom and any resolution, so the same mark is drawn on the preview, painted into a
300 DPI bitmap and written into the PDF without being converted twice.

| Export                                       | Does                                                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `checkMark(mark)`                            | A `ToolError` unless it is four finite numbers with a positive size.                        |
| `clampMark(mark, min?)`                      | Onto the page: no larger than it, no smaller than `min`, moved back inside rather than cut. |
| `moveMark(mark, dx, dy)`                     | Moved, stopped at the page's edges, size kept.                                              |
| `nudgeMark(mark, direction, step)`           | One arrow key's worth.                                                                      |
| `resizeMark(mark, handle, dx, dy, options?)` | One side or corner moved; the opposite one stays. `ratio` keeps the shape.                  |
| `growMark(mark, direction, step, options?)`  | Resizing from the keyboard: the top-left corner stays.                                      |
| `markBetween(from, to)`, `isUsable(mark)`    | The rectangle of a drag, and whether it is large enough to keep.                            |
| `centeredMark(center, size)`                 | A mark of a size around a point, pushed back inside the page.                               |
| `fractionRatio(shape, shown)`                | Width over height in fractions for a picture of a real shape on a page of a real shape.     |
| `markToBox(mark, shown)`                     | The mark in the units of `shown` (points, CSS pixels), from the top left.                   |
| `markFromEdges(edges, shown, pad?)`          | The other way, grown by `pad` and cut to the page; null when nothing is left.               |
| `markToPixels(mark, pixels)`                 | Whole pixels of a drawn page, **edges moved outwards**: a pixel touched at all is inside.   |
| `markToPageRect(mark, frame)`                | `{ x, y, width, height, angle }` in the page's own coordinates, for pdf-lib's `drawImage`.  |

## Rules it keeps

- **A mark never leaves the page.** Every function that changes one returns a mark inside
  `[0, 1]` on both axes. Moving stops at an edge; it does not shrink the mark.
- **Resizing is anchored.** The side or corner opposite the handle does not move, including when
  the moved one meets the page's edge or the smallest size (`MIN_MARK`, one hundredth of a side).
- **Pixels round outwards.** `markToPixels` uses `floor` for the near edges and `ceil` for the far
  ones. A redaction that rounded to the nearest pixel could leave a sliver of a letter showing.
- **The page's own coordinates take the crop box and the rotation.** `frame` is the page's crop box
  (which need not start at the origin) and its `/Rotate`; `markToPageRect` returns the corner that
  is shown at the mark's bottom left and the counter-clockwise angle that makes a picture drawn
  there read upright. The arithmetic is the stamp engine's (`toPageSpace`), so stamps, page numbers
  and marks agree about every turned page.
- Values that are not finite are refused (`checkMark`) rather than guessed at; a distance that is
  not finite counts as no movement.
