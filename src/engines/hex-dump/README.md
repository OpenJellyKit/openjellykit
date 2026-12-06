# hex-dump

Bytes laid out as a hex editor shows them: offset, hex, printable ASCII. Pure functions, no
strings of its own, no dependencies. Used by `files/file-inspector` (header preview) and
`files/hex-viewer` (paged view).

| Function                         | Returns                                                                |
| -------------------------------- | ---------------------------------------------------------------------- |
| `byteHex(byte)`                  | `'0a'`: two lowercase digits.                                          |
| `toHex(bytes, separator = ' ')`  | `'89 50 4e 47'`.                                                       |
| `printable(byte)`                | The ASCII character for 0x20–0x7e, otherwise `'.'`.                    |
| `formatOffset(offset, digits=8)` | `'000000FF'`: uppercase, zero padded, never truncated.                 |
| `dumpRows(bytes, options)`       | `{ offset, hex, ascii }[]`, for a UI that lays the columns out itself. |
| `formatDump(bytes, options)`     | The three columns as one block of text, the last row padded to align.  |

`options`: `offset` (file offset of `bytes[0]`, default 0), `width` (bytes per row, 1–64, default
16; rows wider than 8 get an extra space after the eighth byte), `offsetDigits` (default 8).

Callers slice the bytes themselves (`Blob.slice`), so a dump never needs the whole file in memory.
