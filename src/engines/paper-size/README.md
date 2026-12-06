# paper-size

Names the sheet a page is printed on. Import it as `@/engines/paper-size`. Pure, synchronous, no
dependencies.

| Export                         | Does                                                                                    |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| `matchPaper(width, height)`    | Points in; `{ size, exact, offByMm }`: the closest known sheet, either way up.          |
| `orientationOf(width, height)` | `'portrait'`, `'landscape'` or `'square'` (sides within half a point).                  |
| `pointsToMm`, `pointsToInches` | A PDF point is 1/72 inch.                                                               |
| `roundTo(value, decimals)`     | Rounding for display, never `-0`.                                                       |
| `PAPER_SIZES`                  | ISO A, B and C (0 to 10), DL, JIS B4 to B6, US sizes, ANSI C to E, 16:9 and 4:3 slides. |

A page is `exact` when both sides are within `MATCH_TOLERANCE_MM` (2 mm) of the size; PDF writers
round A4 to 595.28 × 841.89 points, and scanners drift by a millimetre or so. Closeness is the
larger of the two side differences, so a page near on one side only is not given that name. Ties
go to the size listed first, which is the more common one.

Size names (`A4`, `Letter`) are the same in every language and are returned as data; words such as
"portrait" or "close to" belong to the tool that shows them.
