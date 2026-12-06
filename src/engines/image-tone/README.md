# image-tone

Tone and colour-balance arithmetic on straight RGBA (`{ data, width, height }`, the layout of
`ImageData`): histograms and their statistics, Levels and tone-curve tables, and white balance.
Import from `@/engines/image-tone`. Decoding and encoding go through `@/engines/pixel-effects`
and `@/engines/image-canvas`; this engine only measures and changes pixels.

## Tables (pure)

A `Lut` is a `Uint8Array` of 256 entries: entry `v` is what the 8-bit value `v` becomes. Every
adjustment here is a table per channel, so a whole chain of them costs one lookup per value.

| Function                                                | Does                                                                                                                                                                                                             |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `levelsLut(levels)`                                     | Levels: `inBlack`/`inWhite` stretched to `outBlack`/`outWhite` with midtone `gamma` (`t^(1/gamma)`, above 1 lifts). Out-of-range settings are clamped; `inWhite` stays above `inBlack`; reversed outputs invert. |
| `curveLut(points)`                                      | A tone curve through `[x, y]` points by monotone cubic interpolation (Fritsch–Carlson): no overshoot between points. Flat outside the first and last point; no points is the identity.                           |
| `composeLuts(a, b, …)`                                  | One table for several applied in order: `b[a[v]]`.                                                                                                                                                               |
| `applyLuts(pixels, luts)`                               | New pixels with `red`, `green`, `blue` looked up in their tables. Alpha is kept. A table not of 256 entries is a `ToolError`.                                                                                    |
| `identityLut()`, `isIdentityLut(lut)`, `NEUTRAL_LEVELS` | Helpers.                                                                                                                                                                                                         |

## Measuring (pure)

| Function                     | Does                                                                                                                                     |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `histogram(pixels)`          | 256-bin counts of `red`, `green`, `blue` and Rec. 601 `luma` (`luma601`), over pixels that are not fully transparent, and their `count`. |
| `channelStats(bins)`         | `count`, `mean`, `median`, `standardDeviation`, `min`, `max`, and the shares at 0 (`atBlack`) and at 255 (`atWhite`).                    |
| `percentile(bins, fraction)` | The smallest value at or under which `fraction` of the counted pixels lie.                                                               |

## White balance (pure)

Gains are applied in linear light (sRGB decoded with `SRGB_TO_LINEAR`, encoded with
`linearToByte`), so a correction does not shift the midtones the way scaling encoded values would.
Each gain scales its channel to the reference's Rec. 709 luminance, so brightness is kept; gains
stay between `MIN_GAIN` (0.25) and `MAX_GAIN` (4).

| Function                                                         | Does                                                                                                                                                    |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `grayWorldReference(pixels)`                                     | Mean linear colour of the visible pixels.                                                                                                               |
| `whitePatchReference(pixels, share?)`                            | Mean linear colour of the brightest `share` (default 1 %) by luma, leaving out pixels with a clipped channel while any others remain.                   |
| `gainsFor(reference, strength?)`                                 | Gains that make the reference neutral; `strength` 0 to 1 scales them in log terms.                                                                      |
| `neutralGains(color, strength?)`                                 | Gains from a `#rrggbb` colour that should be neutral. A channel under sRGB 8 is a `ToolError` (too dark to judge).                                      |
| `balanceGains(pixels, balance)`, `whiteBalance(pixels, balance)` | `balance` is `{ method: 'gray-world' \| 'white-patch', strength }` or `{ method: 'neutral', color, strength }`. Returns gains, or new pixels and gains. |
| `gainLut(gain)`, `gainLuts(gains)`                               | The tables for gains.                                                                                                                                   |

A picture whose every pixel is transparent is a `ToolError` for every measurement.

## Browser

| Function                                                  | Does                                                                                                                         |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `applyLutsInWorker(pixels, luts, signal?)`                | `applyLuts` in a worker. The pixels' buffer is handed over.                                                                  |
| `fileHistogram(file, signal?)`                            | Decode the first frame (upright, within `EFFECT_MAX_PIXELS`), count in the worker. `{ histogram, width, height, animated }`. |
| `whiteBalanceFile(file, balance, { keepFormat, signal })` | Decode, balance in the worker, encode. `{ blob, type, extension, gains }`.                                                   |

Aborting the signal terminates the worker; the next call starts a fresh one.
