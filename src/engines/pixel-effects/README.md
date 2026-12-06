# pixel-effects

Whole-image pixel filters and a halftone dot screen. Import from `@/engines/pixel-effects`.
Decoding and encoding go through `@/engines/image-canvas`; this engine only changes pixels.

## Pixel functions (pure, run anywhere)

All take `Pixels` (`{ data, width, height }`, straight RGBA like `ImageData`) and return a new
`Pixels`; the input is never changed. Settings out of range are clamped, never rejected. Alpha is
kept unless a function says otherwise. The long ones take an optional `progress(fraction)`.

| Function                                                                                                     | Does                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `applyEffect(pixels, effect, progress?)`                                                                     | Runs one `Effect` (a tagged union of the settings below). What a worker calls.                                                                                                                                                |
| `invert(pixels, alpha)`                                                                                      | 255 minus each channel; `alpha` inverts transparency too.                                                                                                                                                                     |
| `hueShift(pixels, degrees)` / `rotateHue(r,g,b,d)`                                                           | Turns HSL hue, keeping HSL saturation and lightness. Grays are unchanged.                                                                                                                                                     |
| `sepia(pixels, amount)`                                                                                      | The Filter Effects (CSS `sepia()`) matrix, mixed with the original by 0 to 100 %.                                                                                                                                             |
| `posterize(pixels, levels)`                                                                                  | Each channel snapped to 2 to 64 evenly spaced values.                                                                                                                                                                         |
| `solarize(pixels, threshold)`                                                                                | Channel values above the threshold become 255 minus themselves.                                                                                                                                                               |
| `threshold(pixels, { cutoff, auto, dither })`                                                                | Black and white by Rec. 601 brightness, white at or above the cutoff. `auto`: Otsu's method over the visible pixels. `dither`: `none`, `diffusion` (Floyd–Steinberg) or `ordered` (8 × 8 Bayer). Returns `{ pixels, level }`. |
| `sharpen(pixels, { amount, radius, threshold })`                                                             | Unsharp mask per RGB channel: original + amount × (original − blur), where the difference exceeds the threshold.                                                                                                              |
| `sketch(pixels, { radius })`                                                                                 | Pencil look: grayscale colour-dodged with its blurred negative. Flat areas go white, edges dark.                                                                                                                              |
| `pixelate(pixels, { block, colors })`                                                                        | Block averages (alpha-weighted), filled back at full size. `colors` > 0: median-cut palette of that many.                                                                                                                     |
| `blurPlane(plane, w, h, sigma)`                                                                              | Gaussian blur of one channel plane, by three running-sum box passes (cost independent of radius).                                                                                                                             |
| `otsuThreshold(histogram)`, `bayerMatrix(n)`, `medianCut(colors, n)`, `nearestColor`, `lumaPlane`, `flatten` | The building blocks, exported for tests and for tools that need them.                                                                                                                                                         |

## Halftone

`halftone(pixels, { cell, angle })` lays a grid rotated by `angle` with `cell` px between dot
centres, samples 4 × 4 points per cell, and sizes each dot (`dotRadius`) so the ink it leaves, overlaps allowed for, covers the cell's dark
share; full darkness reaches the cell corners and is solid
(transparent counts as paper). It returns `{ width, height, count, dots }` with `dots` as x, y, r
triples. `halftoneSvg(result, { ink, paper })` writes an SVG (paper `null` is transparent). Colours
must be `#rrggbb` (`checkColor`). Limits: `MAX_DOTS` (4 million) and `MAX_SVG_DOTS` (400,000), both
refused with a `ToolError` that says to choose a larger dot size.

## File functions (browser)

| Function                                                                                      | Does                                                                                                                                                        |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `applyEffectToFile(file, effect, { keepFormat, signal, progress })`                           | Decode, run the effect in a worker, encode. `keepFormat` keeps the input format where the browser writes it, else PNG. Returns `{ blob, type, extension }`. |
| `halftoneFile(file, options, { signal, progress })`                                           | Decode, compute the dots in a worker, draw PNG in slices or write SVG. Returns `{ blob, extension }`.                                                       |
| `readPixels(blob, signal)` / `encodePixels(pixels, type)`                                     | The two ends, for a tool with its own pipeline. JPEG output is flattened onto white.                                                                        |
| `imageFacts(file)`                                                                            | Width, height and `animated`, one file at a time: for a shell's `describe`.                                                                                 |
| `effectOutputName(name, suffix, extension)`, `effectOutputType(format, writable, keepFormat)` | Output naming and format choice.                                                                                                                            |

Pictures over `EFFECT_MAX_PIXELS` (40 MP, or the browser's canvas cap if lower) are refused by
the decoder before any pixel is read. Aborting the signal terminates the worker. Only the first
frame of an animation is used.
