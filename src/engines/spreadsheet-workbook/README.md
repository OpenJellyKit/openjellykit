# spreadsheet-workbook

Excel and OpenDocument workbooks to tables of text, and tables of values to an `.xlsx` workbook.
SheetJS (`xlsx`) is loaded on first call. Every call blocks while it parses or writes, so tools
call it from a worker.

| Export                           | Does                                                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `readWorkbook(bytes, options)`   | Every sheet of an `.xlsx`, `.xls` or `.ods` as rectangular rows of strings. `values: 'shown' \| 'raw'`, `maxCells`. |
| `writeWorkbook(sheets)`          | An `.xlsx` with one sheet per entry. Strings stay text (never formulas), numbers and booleans keep their type.      |
| `detectWorkbookFormat(bytes)`    | `xlsx`, `ods`, `xls` or null, from the file signature.                                                              |
| `sheetName(raw, taken)`          | A sheet name Excel accepts: no `\ / ? * [ ] :`, at most 31 characters, unique ignoring case.                        |
| `columnName(i)`, `cellName(r,c)` | `A`, `AA`, `XFD`; `B3`.                                                                                             |

Facts worth knowing:

- Formulas are never evaluated. A formula cell reads as the value the file saved for it;
  `formulas` and `uncalculated` count them per sheet.
- The used range is measured from the cells that hold values, not from the dimension the file
  declares. A sheet whose range is over `maxCells` (default 5,000,000) throws a `ToolError` that
  names it.
- `raw` writes dates and times as ISO 8601 from the date serial, so no time zone is involved, and
  respects the 1904 date system.
- Password-protected workbooks, damaged files and files that are not workbooks throw `ToolError`s
  with their own messages.
