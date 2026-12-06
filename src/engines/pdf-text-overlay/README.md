# pdf-text-overlay

Draws lines of text onto the pages of a PDF: page numbers, Bates numbers, dates, headers, footers,
watermarks. Import it as `@/engines/pdf-text-overlay`. Open and save documents with `@/engines/pdf-pages`;
this engine only draws. pdf-lib loads lazily, inside `stampPages`.

| Function                                         | Does                                                                                           |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `stampPages(document, indices, stampsFor, opts)` | Draws `stampsFor(index)` on each listed page, in place. Returns `{ pages, imageRuns }`.        |
| `rasterizeWithCanvas`                            | The browser's `Rasterizer`: draws a run of text with the device's fonts, as a PNG in points.   |
| `expandTokens(template, values)`                 | `"Page {page} of {pages}"` filled from `values`. Unknown `{name}` is a `ToolError`.            |
| `parseCalendarDate(text)`                        | `"2026-03-31"` (or `/`, `.`) to `{ year, month, day }`; impossible days refused.               |
| `formatCalendarDate(date, format)`               | One of `DATE_FORMATS`: `iso`, `dmy-slash`, `mdy-slash`, `dmy-dot`, `long`, `long-us`, `short`. |
| `localCalendarDate(now)`                         | Today, in the device's time zone. Pass `now` in so tests are fixed.                            |
| `mmToPoints(mm)`, `parseHexColor(hex)`           | Units and colors for pdf-lib.                                                                  |
| `splitRuns`, `isStandardText`, `cleanStampText`  | The text rules below, exposed for tools that want to warn early.                               |
| `placeAt`, `tileCenters`, `toPageSpace`          | The geometry, pure, in points.                                                                 |
| `writeInvisibleText(document, index, words)`     | An invisible text layer on one page (below). Returns `{ written, leftOut, characters }`.       |
| `invisibleText(text)`, `fitWord(...)`            | Its text rule and its sizing, pure, for tools that want to count or test early.                |
| `isolatePageContent(document, page)`             | Wraps a page's existing content in `q … Q`, once per page, before anything is drawn on top.    |

## A stamp

```ts
{ text, anchor, margin, fontSize, color, opacity?, bold?, angle?, tile?: { gap }, fit? }
```

`anchor` is one of `ANCHORS` (`top-left` … `bottom-right`, `center`), measured on the page **as it
is displayed**: a page with a `/Rotate` entry gets its stamp upright in the reader, at the edge the
reader sees. The visible area is the crop box. `margin` is in points from the edges the stamp
touches; a turned stamp keeps the margin with its turned bounds. `angle` is counterclockwise in
degrees about the stamp's centre. `tile` repeats the stamp over the whole page in a brick pattern
(at most `MAX_TILES` copies a page, otherwise a `ToolError` asks for larger text or a wider gap), and
`anchor` is then ignored. `fit` shrinks (never enlarges) a single stamp until its turned bounds fit
inside the margins of each page, so one setting suits large and small pages.

## Text and scripts

Text is cleaned first (Unicode composed, line breaks and control characters become spaces, ends
trimmed); empty text draws nothing. It is then split into runs by whole characters:

- Runs a standard PDF font can draw (Windows-1252: Western European letters, digits, common
  punctuation) are written with Helvetica or Helvetica Bold as real, selectable text.
- Other runs (Polish ż, Cyrillic, Greek, CJK, Arabic, emoji…) go to `opts.rasterize` and are embedded
  as PNG images on the same baseline. Each distinct run is drawn once per document and reused, so
  "Страница 1…300" makes one image plus 300 numbers in text. Without a rasterizer such text is a
  `ToolError` naming the characters. Tools say in their copy that such text becomes an image.

Right-to-left text in an image run reads correctly (the browser shapes it), but a line mixing
directions is laid out left to right run by run.

## Safety

Existing page content is wrapped in `q … Q` before anything is drawn, so a content stream that
leaves the coordinate system changed cannot move the stamp. Stamps are drawn on top of the content.
pdf-lib runs on the calling thread; `stampPages` checks `opts.signal` before each page and yields
every eight pages so a Cancel button stays responsive.

## Invisible text

`writeInvisibleText` makes a page searchable without changing how it looks: the words a recogniser
found on a scan are written in text render mode 3 (neither filled nor stroked), in Helvetica, on
top of the page. Each word is `{ text, x, y, angle, width, height }` in the page's own coordinates:
`x`, `y` the left end of its baseline, `angle` counterclockwise in degrees (add the page's
`/Rotate` turn so the word runs the way it is printed), `width` the advance it must span and
`height` from descender to ascender. The font size makes Helvetica's height equal `height`, and
horizontal scaling (`Tz`, kept between `MIN_STRETCH` and `MAX_STRETCH` percent) makes the advance,
glyph widths without kerning, equal `width`, so selecting a word in a reader highlights the printed
word. A trailing space in `text` is part of the advance, which is how a caller gives readers the
gaps between words.

Text is cleaned as stamps are. What Windows-1252 cannot hold is tried again in its compatibility
form (`ﬁ` becomes `fi`), and otherwise the word is left out and counted, with its characters
listed: never written as other characters. Words with numbers that are not finite, or with no
width or height, are skipped. A page that receives no words is not touched. pdf-lib runs on the
calling thread, so call it from a worker for long documents.
