# pdf-compose

Documents laid out on pages and written as PDFs with real, selectable text: headings, paragraphs,
lists, code, quotes, tables, images, rules and page breaks. Import from `@/engines/pdf-compose`.

Three steps, each usable on its own:

1. **Blocks** (`model.ts`): plain data a tool builds on the main thread and posts to a worker.
   `plainTextToBlocks(text, { keepLineBreaks })`, `htmlToBlocks(html, options)` (DOMPurify, then
   DOMParser; browser only) or `domToBlocks(node)` for a DOM already cleaned. Markdown goes through
   `renderMarkdown` from `@/engines/markdown` and then `htmlToBlocks`.
2. **Layout** (`layout.ts`, pure): `layoutDocument(blocks, setup, metrics, { signal, onProgress,
maxPages })` returns pages of positioned items (text, rectangles, lines, circles, images, links),
   the outline and any characters no font can draw. Tested with a fixed-width fake metric.
3. **Drawing** (`draw.ts`): `composePdf(blocks, setup, { loadFont, customFont, signal, onProgress
})` checks the text, loads the faces it needs, lays out and draws with pdf-lib. pdf-lib blocks
   while it works: call it from a worker. Returns `{ bytes, pages }`.

| Export                                        | Does                                                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `composePdf(blocks, setup, options)`          | Blocks to PDF bytes. Throws `ToolError` for anything a person can fix.                      |
| `loadVendorFont(file, signal)`                | The `loadFont` to pass in a browser or worker: Liberation Sans from `/vendor/pdfjs/`.       |
| `pageSetup({ paper, orientation, marginMm })` | A `PageSetup` from a `@/engines/paper-size` id; `paperPoints`, `mmToPoints`.                |
| `imageBlock(bytes, { alt, width })`           | An image block: JPEG and PNG as they are, other formats redrawn through `image-canvas`.     |
| `embedImage`, `drawImageInBox`                | For tools that place images themselves (no flow): embed, then draw upright by EXIF.         |
| `openFont`, `fontkitMetrics`, `SANS_FILES`    | For tools that measure and draw text themselves: open a font, measure with the real widths. |
| `composePages(plan, setup, options)`          | Pages a tool laid out itself, drawn page by page with the engine's fonts. See below.        |
| `placeLine(page, line, x, top)`               | Puts a line from `breakLines` on a page the way the flow does, for `composePages` plans.    |
| `layoutDocument`, `breakLines`, `pickFace`    | The layout and its parts, for tests and for tools that only need measuring.                 |
| `checkDocument`, `complexScripts`             | The checks made before any font is loaded: length, image count, scripts it cannot shape.    |

## Pages a tool lays out itself

A tool whose layout is not a flow of blocks (a spreadsheet printed as a table split across pages,
for instance) builds its own pages and lets the engine draw them:

```ts
const result = await composePages(
  (metrics, progress) => {
    // Measure with prepareInlines / naturalWidths / breakLines and these metrics, decide the
    // pages, then hand them over. `pages` may be a generator: a long document is then drawn page
    // by page and never held whole.
    return { pageCount, pages: makePages(), outline, missing: () => missingCharacters };
  },
  { width, height, title },
  { loadFont, faces: ['sans', 'sans-bold'], allowMissing: true, onProgress },
);
// result: { bytes, pages, missing }
```

Pages are `{ back, items }` of `PlacedItem`s (text, rectangles, lines), in points from the
top-left corner; `placeLine` turns a measured line into text items. The plan collects the
characters no font has through the `missing` callback it gives `prepareInlines`. By default they
stop the document exactly as in `composePdf`; with `allowMissing` the PDF is written without them
and `missing` lists them, and the tool must say so. `pageCount` over `maxPages` (default
`MAX_PAGES`) is refused before anything is drawn, and a plan with no pages gives one blank page
(a PDF has at least one). Text items must come from `placeLine` with lines measured by
`prepareInlines`, so that characters no font has are collected rather than drawn as boxes. The plan runs after the fonts are loaded, inside
the same worker call, so its measuring and drawing share one set of metrics.

## Page setup

`{ width, height, margins, fontSize, lineHeight, paragraphSpacing?, monospace?, header?, footer?,
title?, author? }`, in points. `header` and `footer` are centred in the margins; `{page}` and
`{pages}` in them become the page number and the page count (`PAGE_TOKEN`, `PAGES_TOKEN`).

## Fonts

Body text is Liberation Sans (regular, bold, italic, bold italic), loaded only for the faces a
document uses and embedded as subsets: Latin, Greek and Cyrillic. Code is the standard Courier font
when every character of the block fits WinAnsi, and Liberation Sans otherwise; monospace plain text
(`monospace` in the setup) is decided the same way line by line. Per character the
order is: the style's face, Liberation Sans regular, then the person's own TTF or OTF font
(`customFont`; collections and WOFF are refused, CFF fonts are embedded whole). A character none of
them has stops the document with a message listing the first twelve.

Hebrew, Arabic and other right-to-left scripts, and Indic and South-East Asian scripts, need
shaping this engine does not do: `composePdf` refuses them by name before loading anything.

## Layout rules

- Greedy line breaking at spaces and after hyphens; a word wider than the line is split between
  characters, never inside an accented letter. Spaces at the end of a line take no room.
- A line break in the text (`"\n"`) is kept, and so are the spaces that open the line (indentation in code and plain text).
- A heading moves to the next page unless two lines of what follows fit under it. A paragraph's
  first or last line is not left alone on a page where moving one line avoids it.
- Lists have hanging indents, bullets drawn as shapes (one per level), numbers from `start`, and
  task boxes (`checked`).
- Tables take column widths from their content (each column's longest line where all fit, shared
  out by need where not), wrap cells, repeat the header row after a page break, and move a row to
  the next page whole. A row taller than a page is split between lines.
- Images: their pixel size at 96 per inch, or `width`, never wider than the column or taller than
  the page; moved to the next page when they do not fit. JPEGs are embedded byte for byte and drawn
  upright by their EXIF orientation.
- Links: only `http`, `https` and `mailto` become link annotations. Headings become bookmarks.

## Limits

`MAX_CHARACTERS` (2,000,000), `MAX_IMAGES` (500), `MAX_PAGES` (2,000, or `maxPages`),
`MAX_PNG_PIXELS` (40 MP: pdf-lib decodes PNGs fully). Nesting past 40 levels of blocks, or 400 of
HTML elements, is refused.

Not here: CSS, floats and columns, right-to-left text, hyphenation dictionaries, footnotes, and
fetching anything (images must be in the document or supplied by the caller).
