# pdf-stamp

Writes a line of text onto chosen pages of an open PDF: page numbers, Bates numbers, headers,
footers, dates, labels. Import it as `@/engines/pdf-stamp`. pdf-lib loads lazily, inside
`stampPages`. Open and save documents with `@/engines/pdf-pages`.

| Export                                   | Does                                                                                      |
| ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| `stampPages(document, stamps, options?)` | In place. Each `Stamp` is `{ index, text, position, margin, size, font, color }`.         |
| `canvasTextRasterizer()`                 | The browser's rasterizer (canvas), to pass as `options.rasterize`. Main thread or worker. |
| `splitRuns(text)`                        | `[{ text, kind: 'font' \| 'image' }]`: what is written as text and what as an image.      |
| `isStandardFontText(text)`               | True when Helvetica, Times and Courier can all draw it (WinAnsi: Latin-1 plus 27 extras). |
| `anchorBox(page, box, position, margin)` | Bottom-left corner of a box at one of the nine `STAMP_POSITIONS`, on the displayed page.  |
| `toPageSpace(pageBox, u, v)`             | A displayed point in the page's own coordinates, and the angle that reads upright there.  |
| `displaySize(pageBox)`                   | Width and height as displayed, after the page's rotation.                                 |
| `parseHexColor(value)`, `mmToPt(mm)`     | `#1a2b3c` (or `#abc`) to `{ r, g, b }` from 0 to 1; millimetres to points.                |

`stampPages` options: `rasterize`, `signal` (checked before each stamp), `onProgress(done,
total)`. It returns `{ pages, imageRuns }`: how many pages were stamped, and how many runs of text
went in as images, so a tool can say so.

## Text and scripts

The standard PDF fonts only have glyphs for Western European text. `splitRuns` keeps digits,
Latin-1 letters and common punctuation as real text, which stays selectable and searchable, and
sends any other characters to the rasterizer, which draws them with whatever system font the
browser has and returns a PNG. So `第 3 页` becomes an image, the text `3`, and another image.
Each distinct run and style is drawn once per call, however many pages use it.

Text containing a right-to-left script (Hebrew, Arabic and others) goes to the rasterizer whole, so
the browser's bidirectional ordering is kept. Text is NFC-normalised first; a letter keeps its
combining marks; line breaks and control characters become spaces.

Without `rasterize`, text that needs it is refused with a `ToolError` (this is what happens in
unit tests unless a fake is passed). Tools should say in their copy that such text is placed as
an image.

## Placement

Positions are named as the page is _displayed_: a page whose file turns it 90 degrees is stamped
along its displayed bottom edge, reading upright. The page's crop box is the frame, including
crop boxes that do not start at the origin. `margin` is in points from the edges the position
names; the text box is the font's ascent plus descent (or the image's, whichever is larger).

Before the first stamp on a page, its existing content is wrapped in `q … Q`, so the stamp starts
from a clean graphics state whatever the page left behind. A contents array shared with another
page is copied first, so a stamp never appears on a page it was not meant for.

Sizes run from `MIN_SIZE` (4) to `MAX_SIZE` (200) points; margins from 0 to `MAX_MARGIN`
(200 mm). Anything else is a `ToolError`.
