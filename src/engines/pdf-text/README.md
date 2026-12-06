# pdf-text

The text layer of a PDF, and the heuristics that turn it back into lines, paragraphs and headings.
Import it as `@/engines/pdf-text`. pdf.js loads through `@/lib/vendor/pdfjs`, on the first call to
`extractPdfText`; everything else is pure and synchronous.

| Export                                        | Does                                                                                            |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `extractPdfText(bytes, { signal?, onPage? })` | `{ title, pages: [{ number, runs }] }`. Takes over the buffer. Passwords refused by the loader. |
| `toRuns(items)`                               | pdf.js `getTextContent().items` to `TextRun`s: text, baseline, width, size, direction.          |
| `streamText(runs)`                            | The text in the file's own order, broken where pdf.js saw line ends. Follows columns.           |
| `layoutLines(runs)`                           | Lines rebuilt from baselines, top first, spaces from gaps. Reads straight across columns.       |
| `groupBlocks(lines)`                          | Paragraphs: consecutive lines of a similar size, less than 1.7 line heights apart.              |
| `layoutText(runs)`                            | `layoutLines` + `groupBlocks` as text, a blank line between paragraphs.                         |
| `bodySize(blocks)`                            | The size most characters are set in, to half a point.                                           |
| `headingLevels(blocks, options?)`             | 1, 2, 3 for blocks clearly larger than body text and short; 0 for the rest.                     |
| `tidyText(text)`                              | Trims line ends, at most one blank line in a row.                                               |
| `readPageLayout(page, { signal? })`           | One pdf.js page as shown: size, rotation, `PlacedRun`s, `Rule`s, image count. See below.        |
| `placeRuns(items, viewTransform)`             | pdf.js text items to `PlacedRun`s in display space: a box, a baseline, size, `horizontal`.      |
| `findRules(fnArray, argsArray, OPS, view)`    | The horizontal and vertical lines an operator list draws, in display space, and its images.     |
| `multiply(first, second)`                     | Composes two PDF transforms (`second` applied first), as pdf.js's `Util.transform`.             |

## What the heuristics do

- **Lines.** Runs whose baselines are within 45% of the font size share a line, so superscripts
  stay. A gap wider than 15% of the font size becomes a space. A line mostly written right to left
  is ordered from the right. A second copy of the same string a hair to the side (fake bold) is
  dropped. Rotated runs become lines of their own.
- **Paragraphs.** A change of size of more than 10%, a gap over 1.7 line heights, or a line that is
  not below the previous one starts a new block. A word hyphenated at a line end is closed up and
  keeps its hyphen (`well-` + `known` gives `well-known`).
- **Headings.** Body size is the character-weighted mode. A block at least 1.15 times larger, of at
  most 3 lines and 200 characters, is a heading; distinct heading sizes across every block passed
  in, largest first, are levels 1 to 3. Pass the whole document's blocks so levels agree.

## Page geometry

`readPageLayout`, `placeRuns` and `findRules` answer "where is it on the page as a person sees it":
display space, in points, origin at the top left, y growing downwards, the page's /Rotate applied.
Text drawn sideways on a rotated page so that it reads upright comes out `horizontal`; text a
reader sees turned does not.

- **Runs.** The box is the advance width along the baseline and 0.8 of the size above it, 0.2
  below. Items without six finite numbers in their transform, or with no size, are left out.
- **Rules.** Stroked straight segments within half a point of level or upright and at least 2
  points long; filled rectangles 3 points thin or thinner (drawn as a rule of that thickness); and
  the four edges of other filled rectangles (shaded cells), unless they cover the page. The
  transform stack (`q`/`Q`/`cm`), forms and groups are followed, and the line width is kept.
  Curves and slanted lines are ignored. Reading stops after 200,000 segments or 20,000 rules,
  with `truncated` set.
- **Images.** Counted, so that a page with images and no text can be called a probable scan.

None of this sees bold, colour or tagged structure, and scanned pages have no text layer at all
(their pages come back with no runs). Tools should say so.
