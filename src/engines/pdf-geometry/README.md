# pdf-geometry

Every page's boxes, rotation and size, read with pdf-lib (loaded on first use) without rendering.
Import it as `@/engines/pdf-geometry`. Pair it with `@/engines/paper-size` to name the sheet.

| Export                                    | Does                                                                                   |
| ----------------------------------------- | -------------------------------------------------------------------------------------- |
| `readGeometry(bytes, { signal? })`        | `{ encrypted, pages: PageGeometry[] }`. Refuses damaged files and files with no pages. |
| `describeGeometry(document, { signal? })` | The same for a document already open with pdf-lib.                                     |
| `pageNodes(lib, document)`                | The page objects in order; each tree node entered once, so loops and fan-out end.      |
| `pageGeometry(lib, context, node, n)`     | One page's `PageGeometry`, from its page dictionary.                                   |
| `intersect(a, b)`                         | The overlap of two boxes, or null.                                                     |
| `normalizeRotate(value)`                  | `/Rotate` as readers apply it: 0, 90, 180 or 270; anything not a multiple of 90 is 0.  |

A `PageGeometry` holds, in points with the page's `/UserUnit` applied:

- `media`, the sheet (inherited from the page tree if need be; US Letter when missing or broken,
  as readers assume);
- `crop`, the visible area clipped to the media box, and `cropSet` saying whether the file sets it;
- `bleed`, `trim`, `art`, clipped to the media box, or `null` when the page does not set them (they
  then mean the crop box);
- `rotation`, and `width` × `height`: the crop box turned by the rotation, which is the size a
  reader shows.

Boxes are normalised: corners written in any order give a positive width and height.

Encryption does not stop the reading, because page sizes are not encrypted: `encrypted` is true and
the pages are there. A file that keeps its page list inside encrypted object streams cannot be
read; that is refused in words that say so. pdf-lib parses on the calling thread, so tools call
this from a worker.
