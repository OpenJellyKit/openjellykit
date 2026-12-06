# pdf-page-geometry

Page geometry for PDF tools that change a page's size or visible area: resizing to a paper size,
adding margins, cropping. Import it as `@/engines/pdf-page-geometry`. Open and save documents with
`@/engines/pdf-pages`; this engine works on the `PDFPage` objects in between. pdf-lib loads lazily,
inside the functions that change a page.

All lengths are PDF points (1/72 inch). Boxes are `{ x, y, width, height }` from the lower-left
corner, in the page's own coordinate space (before its rotation).

| Function                                      | Does                                                                                           |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `toPoints(value, unit)`, `POINTS_PER`         | `mm`, `in`, `pt` to points.                                                                    |
| `pointsToMm(points)`                          | For messages; one decimal.                                                                     |
| `checkLength(value, what)`                    | A typed length: finite and not negative, or a `ToolError` naming `what`.                       |
| `checkPageSize(size)`                         | `ToolError` unless each side is between 3 and 14,400 points (the limits PDF sets).             |
| `normalizeBox`, `intersectBoxes`              | Boxes written from any corner; overlap or `null`.                                              |
| `insetBox(box, sides)`                        | Moves each side in (negative: out). `null` when nothing is left.                               |
| `displayedSize(size, rotation)`               | The size as shown, after the page's rotation.                                                  |
| `unrotateSides(sides, rotation)`              | Sides as the person sees them (top = top of the screen) to the page's own sides.               |
| `fitInside(content, target, { enlarge })`     | Uniform scale and lower-left offset that centre `content` inside `target`.                     |
| `readGeometry(page)`                          | `{ media, visible, rotation }`: visible is the crop box clipped to the media box.              |
| `setCropBox(page, box)`                       | Sets the crop box; removes bleed, trim and art boxes so none disagrees. Content stays, hidden. |
| `reshapePage(page, { box, clip, transform })` | New media and crop box; content clipped to `clip` (old coordinates), then scaled and moved.    |

## Rules

- **Nothing is re-rendered.** `reshapePage` wraps the existing content streams in
  `q [cm] re W n … Q`, so text stays text and images keep their resolution. The clip keeps content
  that was hidden outside the old crop box from showing in the new space.
- **Rotation is kept.** Work out a target in the orientation the person sees with `displayedSize`
  and `unrotateSides`, then convert it back; the page's `/Rotate` entry is not changed.
- **Annotations move with the content**: `Rect`, `QuadPoints`, `Vertices`, `L`, `CL` and `InkList`
  are transformed; `RD` (distances) is scaled. Appearance streams map onto `Rect`, so links,
  comments and form widgets stay over what they belong to.
- Bleed, trim and art boxes are removed by both writers: after a resize or crop they would no
  longer describe the page.
- A page with unbalanced `q`/`Q` operators is protected by pdf-lib's own normalisation, which wraps
  the original content in a balanced pair before this engine adds its own.
