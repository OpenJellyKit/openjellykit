# svg-shape

Path data for generated SVG shapes, and SVG packed for CSS. Framework-free.

| Export                                               | What it does                                                                                                                                 |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `num(value, digits = 2)`                             | Rounds a coordinate for output: no trailing zeros, never `-0`.                                                                               |
| `polylinePath(points, closed?, digits?)`             | `M … L …` through the points, `Z` when closed.                                                                                               |
| `smoothPath(points, { closed?, tension?, digits? })` | A Catmull-Rom spline through every point as cubic Béziers. `tension` 0 to 1 (1 is the standard spline). Closed curves join without a corner. |
| `svgDataUri(svg)`                                    | `data:image/svg+xml,…` with only URL- and CSS-breaking characters escaped.                                                                   |

Used by `design/svg-wave-generator`, `design/svg-blob-generator` and
`design/dashed-border-generator`.
