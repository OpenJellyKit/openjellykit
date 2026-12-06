# pdf-pages

Page-level PDF work: read the pages a person typed, open a PDF with honest errors, and copy,
reorder, repeat and rotate pages without re-encoding anything. Import it as `@/engines/pdf-pages`.
pdf-lib loads lazily, inside the functions that need it.

| Function                                     | Does                                                                                                      |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `parsePageRanges(spec, pageCount, options?)` | `"1-3, 5, 8-"` to zero-based indices, in the order written. Sync, pure.                                   |
| `openPdf(bytes, { name? })`                  | Loads with pdf-lib. Encrypted files are refused (password versus restrictions told apart), never ignored. |
| `copyPages(document, indices, { signal? })`  | A new document of those pages, in that order; repeats allowed.                                            |
| `assemblePages(refs, { signal? })`           | The same across several documents: `[{ document, index }, …]`. For interleaving or joining.               |
| `rotatePages(document, indices, turn)`       | In place, clockwise by 90, 180 or 270, on top of the existing rotation. Lossless.                         |
| `savePdf(document)`                          | Bytes.                                                                                                    |
| `describePdf(document)`                      | `{ pageCount, pages: [{ width, height, rotation }] }`, media box in points.                               |
| `pdfFileName(original, suffix)`              | `"Report.PDF"`, `"rotated"` to `"Report-rotated.pdf"`.                                                    |
| `normalizeRotation(angle)`                   | Any angle to 0, 90, 180 or 270.                                                                           |

## Page selections

Groups are separated by commas, semicolons or line breaks. Each group is a page (`7`), a range
(`2-5`, `2 to 5`, any dash), an open range (`8-`, `-3`), `last` (also as an end: `5-last`), or
`odd`, `even`, `all`. Case-insensitive; full-width digits are read as digits.

Options: `allowDuplicates` (default false: a repeated page is an error naming the group) and
`allowDescending` (default false: `5-2` is an error; when allowed it gives 5, 4, 3, 2). A tool that
treats the selection as a set (remove, rotate) allows duplicates and dedupes.

Every failure is a `ToolError` that quotes the group and says why: malformed, page 0, past the end
(with the page count), backwards, repeated, matching nothing (`even` in a one-page file), or over
`MAX_SELECTION` (100,000) indices.

## Copying

Copies keep each page's size, boxes and rotation, inherited values included. Links between pages
that come along keep working; links to pages left behind are dropped; form fields, notes and the
structure tree of other pages are not dragged along (see `copy-pages.ts`). Repeats of a page share
its content. Title, author, subject and creator come from the first page's document; no producer
is written.

`copy-pages.ts` mutates its source while preparing, so open a document for copying with `openPdf`
and do not save that same object afterwards. `rotatePages` works on the opened document itself;
save it to keep everything else in the file (outline, forms, attachments) as it was.

pdf-lib parses on the calling thread. Callers that run on the main thread should check their abort
signal between steps.

## The page model

`page-model.ts`: the pages of one or more PDFs as a list a person rearranges before anything is
written. It is what the page grid (`@/ui/pdf-pages`) edits, and it touches no PDF: every function
is pure and returns a new list, or the same one when nothing changed.

A `PageList` holds `pages` (each `{ id, source, pageIndex, rotation, removed, splitBefore, blank? }`),
what is `selected`, and the `sources` in the order they were added. `source` is whatever id the
caller gives a file; a blank page has `source: null`.

| Function                                                                                                   | Does                                                                                                                                    |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `emptyPages()`, `addSource(list, source, pageCount)`                                                       | Start a list; add a file's pages at the end.                                                                                            |
| `moveEntries(list, ids, index)`, `moveBefore(list, ids, beforeId)`                                         | Move one or many pages, keeping their own order. `index` counts the pages that stay.                                                    |
| `removeEntries`, `restoreEntries`, `toggleRemoved`, `restoreAll`, `purgeRemoved`                           | Deleting marks a page; it stays in the list (to be shown as a ghost) until purged.                                                      |
| `turnEntries(list, ids, turn = 90)`                                                                        | Clockwise by a multiple of 90, on top of the rotation the page has in its file.                                                         |
| `duplicateEntries`, `insertBlank(list, beforeId, size)`                                                    | A copy after each page; a blank page of a size in points.                                                                               |
| `reverseEntries(list, ids?)`, `sortToOriginal(list)`                                                       | Reverse all or only the chosen pages in place; back to the order of the files.                                                          |
| `toggleSplit`, `clearSplits`, `splitParts(list)`                                                           | Mark where a new part starts; the kept pages as those parts.                                                                            |
| `selectOnly`, `toggleSelected`, `selectRangeTo`, `selectAll`, `selectNone`, `selectParity`, `selectSource` | Selection. `scope: 'live'` leaves deleted pages out.                                                                                    |
| `selectTyped(list, spec, numbering)`                                                                       | Select what a person typed, read by `parsePageRanges`. `numbering`: `'position'` (as the pages stand) or `'original'` (as in the file). |
| `livePages`, `positions`, `isReordered`, `isChanged`, `selectedPages`                                      | Questions a tool asks before it writes.                                                                                                 |
| `createHistory`, `commit`, `replacePresent`, `undo`, `redo`                                                | Undo history (200 steps). A change of selection alone takes no step.                                                                    |
| `planPages(entries)`                                                                                       | What to write for those entries: `{ source, pageIndex, turn }` or `{ blank }`.                                                          |

## Writing from the model

| Function                                                   | Does                                                                                                                                       |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `composePages(pages, { signal? })`                         | `assemblePages` plus a clockwise `turn` per page (each copy of a repeated page on its own) and blank pages anywhere in the order.          |
| `writeDocuments(sources, parts, { signal?, onProgress? })` | One PDF per part from `planPages` output. Opens each source that is used once, with `openPdf` and its refusals; never reads an unused one. |

`writeDocuments` is what the page area runs in its worker. A part with no pages, or a page that
names a source that was not given, is a caller's mistake and throws a `RangeError`.
