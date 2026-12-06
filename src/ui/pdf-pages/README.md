# pdf-pages

The page desk: thumbnails of the pages of one or more PDFs that a person can select, drag, rotate
and delete, and the way to write the result. Import it as `@/ui/pdf-pages`; the usage example and
the table of pieces are in `docs/SHELLS.md`, "UI areas". Its words are in
`src/strings/ui/pdf-pages.ts`.

The list of pages and everything done to it is the page model in `@/engines/pdf-pages`. This
folder is the interface: it never changes a list except through the model's functions, so a tool's
`logic.ts` can reason about the same list without React.

## Files

| File                  | Holds                                                                                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`            | The public surface. The only file a tool imports.                                                                                                     |
| `desk.ts`             | `usePageDesk`: the open files (pdf.js documents for viewing), the list with its history, opening with a password, and `write`, which runs the worker. |
| `PageDesk.tsx`        | The shell a page loads: drop area, limits, notices, announcer. It loads the three files below when the first file arrives.                            |
| `PageWorkspace.tsx`   | What a desk shows once it has pages: files, bars, grid, the tool's output.                                                                            |
| `PageOutput.tsx`      | The button that writes, with progress and Cancel, and the download.                                                                                   |
| `PasswordDialog.tsx`  | Asks for the password of a protected file, for viewing only.                                                                                          |
| `PageGrid.tsx`        | The listbox of pages: taps, dragging, the keyboard path, the move mode.                                                                               |
| `PageCell.tsx`        | One sheet. Memoised; it draws nothing itself.                                                                                                         |
| `PageToolbar.tsx`     | The selection bar (typed range, all, odd, even) and the action bar.                                                                                   |
| `thumbnails.ts`       | Draws thumbnails as cells near the screen and releases them far from it. No React.                                                                    |
| `render-queue.ts`     | Which thumbnail is drawn next, and cancelling the ones that left. Pure.                                                                               |
| `thumbnail-budget.ts` | Canvas sizes and the memory ledger. Pure.                                                                                                             |
| `layout.ts`           | Where a dragged page lands, where arrow keys lead, edge scrolling. Pure.                                                                              |
| `write.worker.ts`     | Runs the engine's `writeDocuments` off the main thread.                                                                                               |

## Rules it keeps

- **Thumbnails cost nothing until they are near.** Two IntersectionObservers per grid: within three
  quarters of a screen a cell is queued to be drawn once it has stayed there for a moment, newest
  batch first; leaving before its turn drops it, leaving mid-drawing cancels pdf.js; three and a
  half screens away a drawn cell gives its canvas back. Canvases are emptied at the start of a
  frame, a few milliseconds' worth at a time: emptied anywhere else, the main thread can be left
  waiting for the compositor. pdf.js draws on the main thread, so two
  pages are drawn at a time while the screen is still, one while it scrolls, and none are started
  while it scrolls faster than a screen and a half a second. A ledger holds all
  canvases under 160 MB (64 MB where the pointer is coarse), and no thumbnail has more than 640,000
  pixels or is drawn above three times the CSS size.
- **Nothing jumps.** Every cell is the same size. The sheet inside takes the page's shape from
  `--aspect`, set from the page's size before a pixel is drawn (the file's first page until then).
  A turn rotates the canvas with CSS; it is never drawn again.
- **Paper stays white.** The desk darkens in the dark theme, the sheets do not, so marks on a sheet
  use fixed on-paper colours, not the theme's ink.
- **State is never colour alone.** Selected: a ring and a check mark. Deleted: struck through,
  faded and captioned. Split: a dashed line and a "Part n" label.
- **A page's name contains its caption.** The line under a sheet ("3 · was 7") appears word for
  word in the option's accessible name ("Page 3, was 7, of 12"), for people who speak to their
  computer (WCAG 2.5.3). What is printed on the sheet is drawn from `data-label` by the stylesheet
  and repeated in the name.
- **Dragging is pointer events**, not HTML drag and drop: mouse and pen lift after 6 px, a finger
  after resting 350 ms (a swipe scrolls). Once a page has lifted, `touchmove` is cancelled so the
  screen stays put. The screen scrolls near an edge only after the pointer has moved towards it.
- **A protected file is for looking at.** Its password goes to pdf.js and is kept nowhere else.
  `desk.blockedBy` lists protected files that kept pages come from; nothing is written while there
  are any.
- **Writing is a worker's job** and stops at once when cancelled. Progress that arrives after the
  result is dropped.

## Tests

Unit tests beside the pure files (`*.test.ts`); the model's are in the engine. The behaviour in a
browser is tested by the three tools' `tool.e2e.ts` files, in every browser project, with the
fixtures and gestures in `e2e/page-grid.ts`: mouse and finger drags, real touches in the Chromium
phone project, the keyboard path with its announcements, protected files, a page that cannot be
drawn, and a 1,000-page file (time to first thumbnail, frame times while scrolling, canvases held).
