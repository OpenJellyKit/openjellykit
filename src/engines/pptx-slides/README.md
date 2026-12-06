# pptx-slides

PowerPoint `.pptx` files read into a neutral slide model, and that model drawn as a PDF. Import
from `@/engines/pptx-slides`. No library of its own: `fflate` unzips, `fast-xml-parser` parses,
`pdf-lib` draws, and fonts, metrics and the checks on what text can be written come from
`@/engines/pdf-compose`.

Two steps, each usable on its own:

1. **Read** (`reader.ts`, pure: Node, worker or page). `openPptx(bytes)` unpacks the file within
   the caps below and returns a `Presentation`: `width` and `height` in points, `slideCount`,
   `title`, deck-wide `features`, `isHidden(index)` and `readSlide(index, { notes })`. Slides are
   read one at a time, so a long deck never sits in memory as a model all at once.
2. **Draw** (`pdf.ts`). `presentationToPdf(presentation, options)` draws the chosen slides into a
   new PDF, one page per slide at the slide's own size, with real text in Liberation Sans, and
   optionally pages of speaker notes after each slide or at the end. pdf-lib blocks while it works:
   call it from a worker. Returns `{ bytes, pages, slides, deck, missing }`.

`layoutText(frame, width, height, metrics)` is the text layout on its own (tested with a
fixed-width fake metric); `buildPptx(spec)` writes a small `.pptx` from hand-written slide XML, for
tests and for samples built in code.

## The model (`model.ts`)

Points, top-left origin, y down, everything resolved. A `Slide` has a `background` (a colour or a
picture), `items` back to front (the master's and layout's own shapes, then the slide's), `notes`
(one string per paragraph) and `features` (see below).

- `shape`: a `placement` (box, clockwise rotation, flips), `paths` (its outline as move, line and
  cubic commands in its own box; `null` when the geometry is not one the model draws), `fill`,
  `imageFill`, `stroke` (width, colour, arrow ends) and `text`.
- `picture`: the image bytes and sniffed format, the crop, a clip outline when it is not a
  rectangle, and an outline.
- `table`: column widths, rows with cells (span, row span, text, fill, four borders).
- `TextFrame`: paragraphs (alignment, margin, hanging indent, bullet or number already worked out,
  line spacing, spacing before and after) of runs (size, bold, italic, monospace, underline,
  strike, colour, superscript), insets, vertical anchor, wrap, `normAutofit` scale and line
  spacing reduction, and vertical text as a quarter turn.

## What the reader resolves

- **Placeholders.** A slide placeholder (`p:ph` type and index) takes its position, size, body
  properties and list styles from the layout placeholder with the same index (else the same type),
  and then from the master placeholder of its kind (title, body, date, footer, number). Text takes
  each property from the first of: the run or paragraph, the shape's list style, the layout's, the
  master's, the shape style's font colour, the master's title, body or other text style, the
  presentation's default text style.
- **Colours.** sRGB, scheme colours through the master's colour map (with layout and slide
  overrides) and the master's theme, system, preset, scRGB and HSL colours; the modifiers lumMod,
  lumOff, satMod, tint, shade, alpha and alphaMod.
- **Shapes.** Fills and outlines from the shape's properties, else the layout's and master's, else
  the shape style's references into the theme. Preset shapes: rectangles, rounded rectangles,
  ellipses, lines and the elbow and curved connectors, triangles, diamonds, parallelograms,
  trapezoids, pentagons, hexagons, octagons, chevrons, block arrows, plus signs and the matching
  flowchart shapes. Freeforms with numeric coordinates, arcs included.
- **Groups**, flattened: each group's offset, child offset and scale, flips and rotation.
- **Pictures** through the slide's relationships, with their crop; video and audio are drawn as
  their poster frame.
- **Tables**: grid, spans, cell margins and anchoring, cell fills and borders, and the first-row,
  banded-row and whole-table parts of the table style when the presentation includes it.
- **Backgrounds**: solid, picture, and the theme's background styles.
- **Slide numbers** in fields, **automatic numbering** (arabic, roman, letters, in all PowerPoint's
  punctuation), symbol-font bullets drawn with characters a text font has.

## What is counted, not drawn (`features`)

Per slide, so a tool can tell the person what is missing: `chart`, `smartArt`, `gradientFill` and
`patternFill` (drawn in their first colour), `wordArt` (warps, outlines, gradient text; the text
is drawn plain), `shadow`, `effect` (glow, reflection, soft edges, 3-D), `animation`, `transition`,
`video` and `audio`, `equation` (the picture PowerPoint stores for older readers is drawn when it
is PNG or JPEG), `vectorPicture` (EMF and WMF), `otherPicture` (GIF, BMP, TIFF, WebP when no
`convertImage` turned it into PNG), `linkedPicture`, `damagedPicture`, `embeddedObject`,
`unsupportedShape`, `tableStyle` (a style the file names but does not contain: a plain grid is
drawn). The deck's `features` holds `embeddedFont`. Characters no font has are left out and listed
in `missing`; text in scripts that need shaping (Arabic, Hebrew, Indic…) is refused with
pdf-compose's own message.

## Layout and drawing

Text is set in Liberation Sans (four faces, loaded only as used, embedded as subsets) and Courier
for runs in a monospaced font. Lines wrap at spaces; a word wider than the line is split between
characters. Single spacing is 1.2 times the size. A frame's `normAutofit` scale is applied, then
text that still overflows a wrapping box is shrunk until it fits, to no less than 40% of its size,
because Liberation Sans is wider than many theme fonts. Rows of a table grow to fit their text.
Rotation and flips are drawn with a transformation about the box centre; text turns but is never
mirrored.

## Limits and hostile input

| Limit                 | Value  | Past it                                        |
| --------------------- | ------ | ---------------------------------------------- |
| `MAX_ENTRIES`         | 20,000 | ToolError                                      |
| `MAX_PART_BYTES`      | 200 MB | that part is not unpacked (a picture: counted) |
| `MAX_UNPACKED_BYTES`  | 600 MB | ToolError (sound and video are never unpacked) |
| `MAX_XML_BYTES`       | 32 MB  | ToolError                                      |
| `MAX_LISTED_SLIDES`   | 10,000 | ToolError                                      |
| `MAX_SELECTED_SLIDES` | 1,000  | ToolError (choose a range)                     |
| `MAX_SHAPES`          | 10,000 | per slide, ToolError                           |
| `MAX_GROUP_DEPTH`     | 32     | ToolError                                      |
| `MAX_OUTPUT_PAGES`    | 5,000  | ToolError                                      |

Sizes are checked against what the zip declares before anything is inflated, and the inflater
writes into a buffer of the declared size, so a lying header yields a truncated part, never a
larger one. Entry names with `..`, a leading slash or a backslash are never unpacked, and a
relationship whose target climbs out of the package resolves to nothing. An XML part with a
DOCTYPE or ENTITY declaration is refused before parsing; the parser expands no entities, and only
the five predefined ones and character references are decoded. XML nested more than 256 deep is
refused.
