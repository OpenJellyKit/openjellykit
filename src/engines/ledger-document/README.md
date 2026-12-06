# ledger-document

The core of business documents that are a table of money lines with totals: expense reports,
invoices built from timesheets, and later quotes, receipts and purchase orders. Framework-free;
pdf-lib loads on the first PDF.

## Money (exact)

Amounts are `bigint` counts of the smallest unit (cents). Nothing is held as a float.

| Function                                        | What it does                                                                                                         |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `LEDGER_CURRENCIES`                             | Currency codes offered, with their decimal places (`JPY: 0`, the rest `2`).                                          |
| `parseMoney(text, digits)`                      | `"$1,234.50"` → `123450n`. Keeps a minus sign. `ToolError` for text, extra non-zero decimals or more than 15 digits. |
| `formatMoney(minor, digits)`                    | `123450n` → `"1,234.50"`.                                                                                            |
| `sumMoney(values)`                              | Exact sum.                                                                                                           |
| `divideRounded(n, d)`                           | Division rounded to nearest, halves away from zero.                                                                  |
| `parsePercent(text)` / `percentOf(minor, rate)` | `"7.25"` → `72500n` (ten-thousandths of a percent, 0 to 100); the share of an amount, rounded once.                  |
| `amountForMinutes(minutes, ratePerHour)`        | Time priced at an hourly rate, rounded once.                                                                         |

## Dates

`parseDate(text, order)` → `YYYY-MM-DD` or null: year-first always, `dmy` / `mdy` for dates with
the year last, calendar-checked (no 31 April). `addDays(date, n)` and `localDate(now)` complete
it. Nothing is handed to `Date` parsing, which differs between browsers.

## CSV

`toCsv(rows)`: RFC 4180, CRLF, quoting where needed, and a leading `'` on cells a spreadsheet would
run as a formula (negative numbers are left alone).

## PDF

`buildLedgerPdf(doc: LedgerDocument)` → `Uint8Array`. The document is plain data (it crosses a
worker boundary): `pageSize` (`a4` | `letter`), `title`, `subtitle`, up to two `parties`, `facts`
(label/value pairs on the right), `columns` (label, relative `width`, `numeric` to right-align), `rows`, `totals`
(the `emphasis` one is drawn bold over a rule), `notes`, and `attachments` (`jpeg`, `png` or
`pdf` bytes with a `name`). The table breaks across pages with its header repeated; report pages
are numbered "Page n of m"; each attachment is captioned "Attachment n: name". pdf-lib is
synchronous inside, so call this from a worker.

The standard PDF fonts cover Windows-1252 only. `unwritableCharacters(texts)`,
`documentTexts(doc)` and `assertWritable(doc)` find what cannot be drawn so a tool can say so
before building (`buildLedgerPdf` also checks). `wrapText` and `pdfText` are exported for tools
that preview the layout.

Errors a person sees (`ToolError`): unwritable characters (listed), a password-protected or
unreadable PDF attachment, an image that cannot be embedded.
