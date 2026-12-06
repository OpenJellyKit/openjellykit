# csv-key

Key columns for tables read by `@/engines/csv-grid`: choose them, normalise their cells, and group
rows that share a key.

Used by `data/csv-join`, `data/csv-diff`, `data/csv-splitter` (split by a column's value) and
`data/csv-random-sample` (stratified samples).

| Function                            | Does                                                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `resolveKeyColumns(refs, headers)`  | `"id, #3"` to 0-based indexes, in order, no repeats. Throws `ToolError` on an empty list or unknown column. |
| `normalizeCell(cell, options)`      | A key cell as compared: trimmed when `trim`, lower-cased unless `caseSensitive`.                            |
| `rowKey(row, columns, options)`     | A row's comparable key. Several columns are encoded so that different cell lists never collide.             |
| `isBlankKey(row, columns, options)` | Every key cell is empty.                                                                                    |
| `groupRows(rows, columns, options)` | `Map<key, rowIndexes>`, keys in first-seen order, rows in table order.                                      |
| `countDuplicates(groups)`           | How many keys occur more than once, and on how many rows.                                                   |

It returns facts, not sentences; its only message is the one for an empty key list. Keys live in a
`Map`, so a value such as `__proto__` behaves like any other.
