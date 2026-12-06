# qr-matrix

Encodes a payload as a QR module grid, lays it out for drawing, and reads codes back from pixels.
Tools that build a structured payload (Wi-Fi, contact card) encode it here; a scanner decodes here.

| Function                                           | What it does                                                                                                                 |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `encodeQr(text, level)`                            | `QrMatrix` (`size`, `version`, `isDark`). `ToolError` when empty or too long.                                                |
| `layoutQr(modules, margin, pixels)`                | Whole-pixel module size, final side and margin offset for a requested size.                                                  |
| `darkRuns(matrix)`                                 | Horizontal runs of dark modules: the unit every renderer draws.                                                              |
| `drawQr(target, matrix, { x, y, cell, color })`    | Fills the runs on anything with `fillStyle` and `fillRect` (a 2D context).                                                   |
| `qrToSvg(matrix, { margin, dark, light, pixels })` | A compact SVG string; colors that are not `#rrggbb` fall back to black/white.                                                |
| `matrixToPixels(matrix, cell, margin)`             | RGBA pixels, black on white. For tests and for checking a code reads back.                                                   |
| `decodeQrPixels(data, width, height)`              | The text of one QR code in RGBA pixels, or null. Lazy-loads `jsqr`; tries inverted codes too. Run it in a worker for photos. |

Encoding is synchronous and light enough to run during render. Decoding walks every pixel.
