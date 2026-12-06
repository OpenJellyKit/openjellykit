# image-filters

Whole-image pixel effects on RGBA data in the shape of `ImageData` (`{ data, width, height }`).
No DOM and no canvas, so the same call runs in a unit test, on the main thread for a small picture
and in a worker for a large one. Decoding, drawing and encoding belong to `@/engines/image-canvas`.
Import from `@/engines/image-filters`.

```ts
import { applyEffect } from '@/engines/image-filters';

const image = context.getImageData(0, 0, width, height);
applyEffect(image, { kind: 'blur', radius: 4 }); // changes image.data in place and returns it
context.putImageData(image, 0, 0);
```

`applyEffect(pixels, effect)` works in place, so a worker can take the buffer, change it and hand
it back with no copy. Settings out of range are clamped (a NaN takes the neutral value); a colour
that is not `#rrggbb` or an unknown effect or look is a `ToolError`. Alpha is never changed, except
by `blur` on a picture that has transparency.

| `kind`      | Settings                                                                        | Does                                                                                                                                                                                                            |
| ----------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `look`      | `look` (`LOOKS`), `intensity` 0–100                                             | A named grade (`GRADES`): mono, saturation, contrast, brightness, S-curve, warmth, output black and white points; mixed with the original by intensity.                                                         |
| `blur`      | `radius` (σ in px, 0–250)                                                       | Gaussian approximated by three box blurs (`boxWidths`), premultiplied by alpha, 16-bit intermediates. Cost is the same at any radius.                                                                           |
| `colorize`  | `color`, `strength` 0–100                                                       | Overlay of the colour on the picture's luma: mid-grey becomes the colour, black and white stay.                                                                                                                 |
| `duotone`   | `shadow`, `highlight`                                                           | Luma mapped onto a straight gradient between the two colours.                                                                                                                                                   |
| `edges`     | `threshold` 0–255 (0 = graded), `invert`                                        | Sobel magnitude of luma, a full black-to-white step = 255.                                                                                                                                                      |
| `emboss`    | `angle` (degrees, 0 = light from the right, counter-clockwise), `strength` 0–10 | Grey relief: 128 minus the Sobel gradient along the light direction.                                                                                                                                            |
| `grain`     | `amount` 0–100 (σ up to 40 levels), `size` 1–16 px, `color`, `seed`             | Near-normal noise on a grid of `size` px, smoothed between grid points; seeded, so stable while a slider moves.                                                                                                 |
| `gamma`     | `gamma` (above 1 lifts midtones)                                                | `255 × (v/255)^(1/gamma)` per channel; 0 and 255 never move.                                                                                                                                                    |
| `grayscale` | `mix` (`rec709`, `rec601`, `average`, `custom`), `red`/`green`/`blue` %         | Weighted sum of the stored (gamma-encoded) values; custom weights need not sum to 100 and clip.                                                                                                                 |
| `vignette`  | `amount` 0–100, `size` 0–100, `softness` 0–100, `light`                         | Moves pixels toward black (or white with `light`) by distance from the centre on an oval of the picture's shape (0 centre, 1 corner): none inside `size`, eased (smoothstep) over `softness`, `amount` at full. |

Also exported: `luma` (Rec. 709 on encoded values), `parseHexColor`, `gammaTable`, `grayWeights`,
`sobel`, `boxWidths`, `vignetteWeight`, and the constants named above.

Memory: `blur` needs three 16-bit planes and `edges`/`emboss` three 32-bit planes the size of the
picture, on top of the RGBA data. Callers cap the picture size.
