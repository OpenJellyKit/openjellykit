# folder-entries

Turns a dropped or picked folder into a flat list of `{ path, size }` and the folders seen.
Only names and sizes are read. No DOM types: the entry shapes are declared here, so it runs in
tests and workers alike.

| Export                        | Does                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| `walkEntries(roots, options)` | Walks `FileSystemEntry` trees from a drop: files, folders (empty ones too), errors. |
| `scanFromFiles(files)`        | The same from `<input webkitdirectory>` files, using `webkitRelativePath`.          |
| `cleanPath(path)`             | Strips leading and trailing slashes.                                                |

`walkEntries` takes `{ limit, signal, onProgress }`, stops with `overLimit: true` past `limit`
files, uses an explicit stack (no recursion) and counts unreadable entries instead of failing.

A drop must take its entries during the event (`item.webkitGetAsEntry()`), before any `await`.

Used by `files/folder-tree-generator`. `files/folder-size-analyzer` has an older private copy of
the same walk and can move to this engine.
