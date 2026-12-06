# table-formats

Reads a table out of text in one format and writes it in another. Used by
`data/table-format-converter`, `data/html-table-to-csv` and `data/csv-pivot-table`.

## Reading

All readers are synchronous and return `{ rows, header }`: `rows` is `string[][]` with every row
padded to the same width, and `header` says what the format itself knows about the first row
(`true` for Markdown and for JSON objects, `false` for JSON arrays of arrays, `null` when the
caller must decide, as for CSV).

| Function                           | Reads                                                                         |
| ---------------------------------- | ----------------------------------------------------------------------------- |
| `readDelimited(text, delimiter)`   | CSV, TSV, `;` or `\|` separated text (via `@/engines/csv-table`)              |
| `readMarkdown(text)`               | The first GitHub-style pipe table, with its column alignments                 |
| `readJson(text)`                   | An array of objects (keys become the header) or an array of arrays            |
| `readLatex(text)`                  | The first `tabular`, `tabular*`, `tabularx`, `longtable` or `array`           |
| `readAscii(text)`                  | Tables drawn with `+---+`, `----+----` (psql) or box-drawing lines            |
| `parseHtmlTables(html, { spans })` | Every `<table>`, with `rowspan`/`colspan` expanded (`repeat` or `blank` fill) |
| `detectTableFormat(text)`          | Guesses which of the above a pasted text is                                   |

`parseHtmlTables` uses the browser's `DOMParser` (pass `parse` to supply another, as the tests do
with jsdom), so it runs on the main thread, not in a worker. Expanded tables are capped at
`MAX_CELLS` (2 million) cells in total, so `rowspan="65534" colspan="1000"` cannot exhaust memory.

## Writing

`writeDelimited`, `writeMarkdown`, `writeHtml`, `writeLatex`, `writeAscii` (`ascii` or `unicode`
lines) and `writeJson` (`objects` or `arrays`). Each escapes what its format needs (`\|` and `<br>`
in Markdown, entities in HTML, `\&` and friends in LaTeX). Markdown requires a header row, so
`writeMarkdown` takes the headers separately: a caller with none chooses their wording.
`displayWidth` measures text in monospaced columns (wide CJK and emoji count two) for padding.

Errors are `ToolError`s with this engine's strings; everything else returns facts, not sentences.
