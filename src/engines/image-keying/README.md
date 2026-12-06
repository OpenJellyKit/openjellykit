# image-keying

Make a background transparent: by chroma (green and blue screens) or by plain colour (a flat
backdrop, removed from the edges inwards or everywhere). Import from `@/engines/image-keying`.

The keying functions are pure and change RGBA bytes in place, so they run in a worker or a unit
test. `editPixels` is the browser half: it decodes with `@/engines/image-canvas`, hands over the
pixels and saves PNG.

| Function                                         | Runs     | Does                                                                                                                                                                                             |
| ------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `chromaKey(data, width, height, options)`        | anywhere | Removes pixels whose chroma (YCbCr, BT.601, brightness left out) is within `tolerance` of `key`, ramps a `softness` band, and pulls the key's dominant channel towards the other two by `spill`. |
| `removeBackground(data, width, height, options)` | anywhere | Removes pixels within RGB `tolerance` of `color`, with a `softness` band. `mode: 'edges'` floods from the border (4-connected, linear, no recursion); `'global'` takes every match.              |
| `detectBackground(data, width, height)`          | anywhere | The most common opaque border colour (5-bit groups, averaged). Throws when the whole border is transparent.                                                                                      |
| `parseHexColor`, `toHexColor`                    | anywhere | `#rrggbb` (or `#rgb`) to channels and back. Throws a `ToolError` for anything else.                                                                                                              |
| `chromaDistance`, `rgbDistance`, `rampAlpha`     | anywhere | The measures above, for tools that preview or explain them.                                                                                                                                      |
| `editPixels(blob, edit, { signal, onStage })`    | browser  | Decode (upright, first frame, at most `MAX_KEYING_PIXELS`), call `edit` with the pixels, save PNG, release everything.                                                                           |

All percentages are 0 to 100 and are clamped; `NaN` counts as 0. Tolerance 100 % is a distance of
0.5 in both measures (`*_TOLERANCE_SPAN`); softness 100 % adds 0.25 (`*_SOFTNESS_SPAN`). Every pass
returns `KeyStats`: pixels cleared, softened and despilled, out of the total.

Not here: machine-learning segmentation of photos, spatial edge blurring (softness is by colour
distance), and anything that needs pointing at a region of the picture.
