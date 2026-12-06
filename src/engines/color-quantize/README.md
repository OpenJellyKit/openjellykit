# color-quantize

Reduces a picture's pixels to a few representative colors, with how much of the picture each one
covers. Pure TypeScript on RGBA bytes (`ImageData.data`), so it runs in a worker, a test or the
page. Decoding and drawing belong to `@/engines/image-canvas`; this engine only counts colors.
Import from `@/engines/color-quantize`.

| Function                         | Does                                                                                                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `samplePixels(rgba, options)`    | Opaque pixels as packed RGB triples. Skips alpha under `alphaThreshold` (128); keeps at most `maxSamples` (100,000), taking every n-th pixel. Deterministic. |
| `medianCut(samples, count)`      | Halves the group with the most pixels times spread along its widest channel until there are `count` groups; each color is its group's mean.                  |
| `kMeans(samples, count, passes)` | Starts from the median-cut colors and refines them (nearest color, then means) until stable or `passes` (16). Deterministic, never worse than its start.     |
| `quantizePixels(rgba, options)`  | `samplePixels` then one of the two (`method`: `kmeans` default, or `median-cut`). Returns `{ colors, sampled, pixels }`.                                     |
| `toHex(r, g, b)`                 | Lower-case `#rrggbb`, rounded and clamped.                                                                                                                   |

Each color is a `Swatch`: `{ r, g, b, hex, count, share }`, where `share` is the fraction (0 to 1)
of sampled opaque pixels it stands for. Results are sorted by `count`, then by hex, and colors that
round to the same hex are merged, so fewer than `count` may come back.

Errors are `ToolError`s: a count outside `MIN_COLORS` to `MAX_COLORS` (1 to 32), and a picture with
no opaque pixel.

Cost: k-means is samples × colors × passes, about 50 million steps at the defaults and 32 colors.
Call it from a worker for anything bigger than a thumbnail. Distances are plain RGB, not a
perceptual space.
