# pdf-stage

One page of a PDF, drawn to fit its column, with boxes on it that a person places, drags, resizes
and removes: the interactive canvas overlay the PDF editors are built on. Import it as
`@/ui/pdf-stage`; the usage example is in `docs/SHELLS.md`, "UI areas". Its words are in
`src/strings/ui/pdf-stage.ts`.

A box is a `Mark` from `@/engines/page-marks`: fractions of the page as shown. This folder is the
interface: it never changes a mark except through the engine's functions, so a tool's `logic.ts`
can reason about the same marks without React, and the same mark is drawn on the preview, painted
into a bitmap and written into the PDF.

## Files

| File                 | Holds                                                                                                             |
| -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `index.ts`           | The public surface. The only file a tool imports.                                                                 |
| `document.ts`        | `usePdfFile(file)`: opens one PDF with pdf.js, asks for a password where one is needed, lets go of it afterwards. |
| `PdfStage.tsx`       | The page and the boxes on it: pointer, finger and keyboard.                                                       |
| `PageNav.tsx`        | Previous, "Page 2 of 5", Next.                                                                                    |
| `PasswordPrompt.tsx` | The in-page form that asks for a protected file's password.                                                       |
| `render.ts`          | `drawPage`: one page onto a new canvas at a size the caller chooses, cancellable. No React.                       |

## Rules it keeps

- **The stage holds no boxes.** It shows the marks it is given and reports every change
  (`onChange`, `onRemove`, `onDraw`, `onPlace`); the tool decides what a box is and what is inside
  its frame (`renderMark`).
- **Paper stays white.** The page is drawn on white in both themes, so the frame, the handles and
  the focus ring use fixed on-paper colours, not the theme's ink.
- **Nothing jumps.** The frame takes the page's shape from its shown size before a pixel is drawn
  (A4 until the first page is known). A page is drawn off screen and swapped in whole, so the old
  picture stays up while a new one is on its way; a resize is drawn once it has settled.
- **A drawing is never left behind.** A page that is no longer wanted (another page, another file,
  the tool closed) is cancelled inside pdf.js, and every canvas is emptied when it is done with.
  The preview is drawn at the device's pixels, at most three times the CSS size and 6 million
  pixels, whatever the screen.
- **Every box is a button.** Tab reaches each one; arrow keys move it (Shift for larger steps),
  Alt with an arrow key resizes it, Delete or Backspace removes it and leaves the keyboard on the
  page. Each keyboard change is announced with the box's position in percent. Selection is a
  frame and handles as well as `aria-pressed`, never colour alone.
- **Dragging is pointer events** with capture, so a drag that leaves the page keeps going and a
  finger works like a mouse. A box and a handle take `touch-action: none`; the paper does only when
  the tool lets a drag draw (`onDraw`), so a page that only takes taps still scrolls under a
  finger. Handles are 12 px to look at and 28 px to take hold of.
- **A protected file's password goes to pdf.js and nowhere else.** The field is emptied as it is
  handed over; nothing is stored. The prompt says what the tool will do with the file before
  anyone types (`note`), because some tools can only save a protected file as pictures.
- **A file that changes mid-flight never mixes with the next one.** `usePdfFile` checks at every
  step that it still belongs to the file on show, and destroys a reader that arrives late.

## Tests

The arithmetic is tested in the engine. The behaviour in a browser is tested by the two tools'
`tool.e2e.ts` files in every browser project: mouse drags, the keyboard path, page changes, a
protected file and its password.
