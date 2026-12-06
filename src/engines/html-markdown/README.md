# html-markdown

HTML from documents to Markdown: clipboard HTML pasted from Word, Google Docs or a web page, and
the HTML `mammoth` makes from a `.docx`. Needs a DOM (a page, or jsdom in tests); DOMParser and
DOMPurify do not exist in workers.

- `htmlToMarkdown(html, options, signal?)`: tidies (optional), sanitises with `cleanHtml` from
  `@/engines/markdown`, then converts with Turndown. Options: `headingStyle` (`atx`/`setext`),
  `bullet` (`-`/`*`/`+`), `codeBlock` (`fenced`/`indented`), `gfm` (pipe tables with alignment and
  row/column spans laid out on a grid, `~~strikethrough~~`; off keeps tables as HTML), `images`
  (`keep`/`drop`), `tidy`. Returns `{ markdown, removed, images, localImages }`: what the sanitiser
  took out, how many images were written, and how many were left out because their address is a
  `file:` path on the copying computer.
- `tidyPastedHtml(html)`: inline-style bold, italic and strike-through become `<strong>`, `<em>`,
  `<del>`; Word's list paragraphs (`mso-list: lN levelM`) become nested `<ul>`/`<ol>`; Office tags,
  comments, styles, Google's wrapper `<b>` and redirect links are removed; `MsoTitle` becomes `<h1>`;
  non-breaking spaces outside code become spaces. The result is not yet sanitised.
- `unwrapRedirect(href)`: the target of a `google.*/url?q=` link (http, https or mailto only).
- `nestingDepth(html)`, `MAX_DEPTH`: input nested deeper than 512 elements is refused with a
  `ToolError` before anything is parsed.

`text/html-to-markdown` predates this engine and keeps its own converter; moving it here is a
central change.
