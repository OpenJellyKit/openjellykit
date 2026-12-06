# byte-order-mark

Finds, removes and adds the Unicode byte order mark (BOM) at the start of a file, on raw bytes.

| Export                        | Does                                                                   |
| ----------------------------- | ---------------------------------------------------------------------- |
| `detectBom(bytes)`            | `{ encoding, length }` for UTF-8, UTF-16 LE/BE, UTF-32 LE/BE, or null. |
| `stripBom(bytes)`             | The bytes after the mark (a view, not a copy).                         |
| `prependBom(bytes, encoding)` | A new array with the mark in front.                                    |
| `isUtf8(bytes)`               | Whether the bytes decode as UTF-8 without error.                       |
| `BOM_BYTES`, `UNIT_WIDTH`     | The mark of each encoding and its code unit width in bytes.            |

`FF FE 00 00` is reported as UTF-32LE, as decoders read it. Used by `files/bom-remover` and
`files/line-ending-converter`.
