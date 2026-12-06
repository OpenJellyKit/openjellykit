# pdf-imposition

Lays the pages of one PDF out on new sheets: several to a sheet (n-up), booklets, and any other
arrangement a tool can describe as cells. Import it as `@/engines/pdf-imposition`. pdf-lib loads
lazily, inside `imposePages`. Open documents with `openPdf` from `@/engines/pdf-pages`.

| Export                                              | Does                                                                                       |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `imposePages(source, sheets, options?)`             | A new document, one page per `Sheet` (`{ width, height, slots: [{ page, cell }] }`).       |
| `gridCells(sheet, columns, rows, options?)`         | Equal cells in fill order. Options: `margin`, `gap` (points), `order` (`ReadingOrder`).    |
| `fitInCell(size, cell)`                             | The scale that fits a size in a cell, and its centred position. Scales up as well as down. |
| `placeTurned(rotation, width, height, scale, x, y)` | Where and at what angle to draw a page its file turns, so it shows upright.                |
| `displayedSizes(document)`                          | Each page's displayed size: crop box (inside the media box), after rotation.               |
| `PAPER_SIZES`, `orient(size, orientation)`          | A3, A4, A5, Letter, Legal and Tabloid in points; turn one portrait or landscape.           |

`imposePages` options: `border` (a thin grey frame around each placed page), `signal` (checked
before embedding and between sheets), `onProgress(done, total)` per sheet.

## What it keeps

Each source page is placed as a form XObject of its visible area (crop box), scaled to fit its
cell and centred, and turned as its file displays it. Content stays vector: text stays text.
A page used several times is embedded once. A slot whose `page` is `null` stays blank; so does a
source page with no content. Title, author and subject come from the source; no producer is
written.

Links, form fields and other annotations do not come along: they belong to the old page's frame,
and pdf-lib cannot move them into a scaled copy. Tools should say so.

`ReadingOrder` is `across` (rows, left to right, top row first), `down` (columns, top to bottom,
left column first), or either with `-rtl` (starting from the right). Margins and gaps above 100 mm,
negative, or leaving no room for a cell are a `ToolError`.
