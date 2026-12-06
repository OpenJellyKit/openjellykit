# pdf-inspect

Reports what a PDF is made of, without changing it: version, encryption, linearization, tagging,
metadata claims, fonts, images, color spaces, annotations and attachments. Import it as
`@/engines/pdf-inspect`. pdf-lib loads lazily, inside `inspectPdf`. It returns facts, not
sentences; each tool words them itself.

| Function                                | Does                                                                                                   |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `inspectPdf(bytes, options?)`           | Everything below in one `PdfInspection`. `{ resources: false }` skips the page walk; `signal` cancels. |
| `inspectAccessibility(bytes, options?)` | `inspectPdf`'s result plus `accessibility` (`AccessibilityFacts`, below); null when `document` is.     |
| `readPdfHeader(bytes)`                  | Sync, no parser: header version, junk before it, linearization, revisions, encryption dictionary.      |
| `iccProfileName(bytes)`                 | The `desc` name of an ICC profile (v2 `desc` or v4 `mluc`), or null.                                   |
| `LIMITS`                                | The work caps below.                                                                                   |
| `colorModel(colorSpace)`                | `gray`, `rgb`, `cmyk`, `lab`, `spot` or `other`: what a space resolves to for print.                   |
| `formatPageList(pages)`                 | `[1, 2, 3, 7]` to `"1–3, 7"`.                                                                          |

`PdfInspection` is `{ header, encrypted, version, document, resources }`:

- `header` (`HeaderFacts`) is read from the bytes alone, so it is there even for an encrypted file
  pdf-lib cannot open. `revisions` is 1 for a file saved once; a linearized file's first-page
  trailer is not counted. `linearization.matchesFile` is false when the file changed after it was
  linearized (fast web view is then lost). `encryption` gives the handler, `method` (`rc4`, `aes`,
  `none`, `unknown`), `keyBits` and the permission bits (bits 9 to 12 are null for revision 2).
  The byte scan can be fooled by `/Encrypt` in an uncompressed string, so when pdf-lib parses the
  file and its trailer has no `/Encrypt`, `inspectPdf` sets `encryption` to null.
- `version` is the later of the header and the catalog's `/Version`.
- `document` (`DocumentFacts`): page count and displayed page sizes (crop box, rotation applied),
  tagging, language, Info strings, outline items, form fields, XFA, document-level JavaScript,
  embedded files (name tree plus file-attachment annotations), output intents with their ICC
  profile names, and the PDF/A, PDF/UA and PDF/X claims found in the XMP (not verified). Null when
  the file is encrypted and its objects cannot be parsed without the password.
- `resources` (`ResourceFacts`): every font, image XObject and color space the pages reach through
  their resources, forms, Type 3 fonts, tiling patterns, shadings, soft-mask groups and annotation
  appearances, each with the 1-based pages that reach it; and every annotation with its flags.
  Shared objects are listed once.

## Accessibility facts

`inspectAccessibility` adds `accessibility` (`AccessibilityFacts`) to the same result:

- `structure` (`StructureFacts`, null without a `/StructTreeRoot`): elements counted once each,
  marked-content and object references, the deepest nesting, element counts by type after the
  role map (`unmappedTypes` lists types that resolve to no standard type), headings in document
  order (`level` null for `H`), figures with and without `/Alt` or `/ActualText` (their own or
  an enclosing element's; `unreadable` in an encrypted file, where the text is ciphertext), tables with and without a `TH` cell (the
  nearest table owns a cell), the pages the tree reaches, `/ParentTree`, `repeatedElements` (a
  loop or a shared element) and `truncated`.
- `tabs` (`TabOrderFacts`): the pages whose `/Tabs` is `/S`, another value or missing, and the
  pages that carry annotations.
- `displayDocTitle`, `languageDeclared`, `titleDeclared` (present even when unreadable) and
  `xmpTitle` (the first `dc:title` entry).
- `content` (`ContentFacts`, null when encrypted): each page's content streams, and the forms
  they draw, read for marked content. Text-showing operators and images (XObjects and inline) are
  counted as inside tagged content (an MCID), inside an `/Artifact`, or outside both, with the
  pages where something is outside; unbalanced `BMC`/`BDC`/`EMC` pages; pages with MCIDs. Vector
  paths are not counted. This says whether content is tagged, not whether the tree's order is the
  right reading order.

- `unresolved` (`UnresolvedFacts`): references that resolved to nothing, a missing object or one
  pdf-lib could not read (in an encrypted file, usually one inside an encrypted object stream).
  `entries` names the catalog entries and the trailer's `Info` that dangle; `document`,
  `resources`, `structure` and `pages` count the misses of each walk. A fact that rests on such an
  object was not read, not found absent.

The walks are iterative and capped by `ACCESSIBILITY_LIMITS` (500,000 structure items, 5 million
content operators, 64 MB of decoded content, forms nested 12 deep, 16 role-map hops): a tree with loops, absurd depth or a
million children ends with `repeatedElements` or `truncated` set, not a stack overflow.

## Limits

- Content streams are not parsed. Inline images and which operators use a color space are not
  seen; a resource that a page lists but never draws is still reported.
- In an encrypted file every text string (title, file names, language) is null: without the
  password those are ciphertext. Names, numbers and structure are still read when pdf-lib can
  parse the objects; with encrypted object streams it cannot, and `document` is null.
- `LIMITS` caps the walk (500,000 dictionary visits, 5,000 fonts, 20,000 images and annotations,
  100,000 outline items and fields, nesting depth 24, 8 MB per decoded stream). Hitting one sets
  `resources.truncated`; loops in the object graph are followed once.

pdf-lib parses on the calling thread: call `inspectPdf` from a worker.
