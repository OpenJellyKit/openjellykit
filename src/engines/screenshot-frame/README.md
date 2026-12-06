# screenshot-frame

Original vector frames around a screenshot, drawn on a 2D canvas: a browser window, a Mac-style
window, a Windows-style window, a generic phone and a generic laptop. No device artwork, fonts or
images are shipped; everything is paths and the system font. Import from
`@/engines/screenshot-frame`. Decoding and encoding stay with `@/engines/image-canvas` (or the
shell).

| Function                                      | Runs     | Does                                                                                                                                                           |
| --------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `layoutFrame(screen, options)`                | anywhere | Every rectangle of the frame in layout units, where one unit is one screenshot pixel: body, screen, title bar parts, phone buttons, laptop lid and base.       |
| `planFrame(screen, options, maxPixels)`       | anywhere | The layout plus the output `scale` and pixel size. Keeps the screenshot's resolution unless the picture would pass `maxPixels` or 16,384 px a side.            |
| `drawFrame(context, plan, look, paint, env?)` | canvas   | Draws background, shadow, frame and chrome; calls `paint(context, rect)` once, clipped to the screen, for the screenshot.                                      |
| `paintSampleScreen(theme)`                    | canvas   | A wordless stand-in page for previews before a screenshot is chosen.                                                                                           |
| `projectedHeight(h, tilt, d)`, `lidRow(...)`  | anywhere | The perspective of a laptop lid leaning back `tilt` degrees seen from `d` away: its drawn height, and for each drawn row the flat row and width scale it uses. |
| `fitText(text, maxWidth, measure)`            | anywhere | Shortens a title or address with an ellipsis, never splitting an emoji or accented letter.                                                                     |
| `traceRoundRect(context, rect, radius)`       | canvas   | A rounded rectangle path from arcs, with one radius or one per corner (older Safari lacks `roundRect`).                                                        |

`FrameOptions` is `{ kind, shadow (0–100), padding (0–50 % of the frame's width), tilt (laptop, 0–40°) }`.
`FrameLook` is `{ theme ('light' | 'dark'), title, address, bodyColor, background (null = transparent) }`.

The chrome scales with the screenshot (one unit per 1,000 px of width, clamped to 0.4–4), so a
Retina capture gets a proportionally thicker title bar. A tilted lid is drawn flat on an off-screen
canvas and copied row by row at its perspective width; `env.createCanvas` makes that canvas and is
injectable for tests.

Errors are `ToolError`s: a screenshot with no size, and a picture too large to draw.
