# pdf-security

PDF passwords and permissions: what a person may choose, whether it is valid, what a file's present
protection is, and the encrypt and decrypt runs with their results checked. Import it as
`@/engines/pdf-security`. It is framework-free and never writes encryption itself: every job goes
to the self-hosted qpdf engine through the typed surface of `@/lib/vendor/qpdf` (`encrypt`,
`decrypt`, `check`), so nothing a person types becomes a qpdf option. New files are always AES-256.

## The option model

| Export                               | Is                                                                                                                             |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `PdfPermissions`                     | `{ printing: 'full' \| 'low' \| 'none', changing: 'all' \| 'comments' \| 'forms' \| 'assembly' \| 'none', copying: boolean }`  |
| `PRINTING_LEVELS`, `CHANGING_LEVELS` | The choices, in order. `ALLOW_EVERYTHING` is the default.                                                                      |
| `toQpdfPermissions(p)`               | The qpdf flags for a choice. `comments` allows comments, forms and signing; `forms` forms only; `assembly` page assembly only. |
| `changingLevelOf(flags)`             | The level a set of flags is, or `'custom'` for a mix (files made elsewhere).                                                   |
| `restrictsAnything(flags)`           | True when any flag holds something back.                                                                                       |
| `samePermissions(a, b)`              | Compares two flag sets.                                                                                                        |

Accessibility extraction (screen readers) is not a choice: PDF 2.0 makes it always allowed for
AES-256 files, and qpdf writes it so. `ReadPermissions.accessibility` is always `true` so a tool can
say it.

## Passwords

| Export                                      | Does                                                                                                                                                                       |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `passwordStrength(pw)`                      | `{ level: 'empty' \| 'weak' \| 'fair' \| 'strong', characters }`: a plain length rule in visible characters (under 8 weak, under 12 fair); one repeated character is weak. |
| `checkNewPasswords(passwords, request)`     | A message per field that is not ready (`userPassword`, `userConfirm`, `ownerPassword`, `ownerConfirm`). For live validation under each input.                              |
| `encryptionJob(passwords, request)`         | The qpdf job, or a `ToolError` for the first problem.                                                                                                                      |
| `needsOwnerPassword(request)`               | True when the request restricts something, so the owner password fields should show.                                                                                       |
| `preparePassword(pw)`, `MAX_PASSWORD_BYTES` | NFKC, as PDF readers prepare a typed password; 127 bytes of UTF-8.                                                                                                         |

`request` is `{ openPassword: boolean, permissions: QpdfPermissions }`. The rules: with an open
password, it must be confirmed; when anything is restricted, an owner password is required,
confirmed and different from the open password (otherwise anyone who opens the file could lift the
restrictions); when nothing is restricted the owner password is the open password; a file with no
open password must restrict something.

## A file's present state

`inspectSecurity(input, { password?, signal })` resolves to a `SecurityState`:

- `{ protection: 'none' }`
- `{ protection: 'open-password', details }`: `details` is null until the right password is given.
- `{ protection: 'permissions-only', details }`: opens for anyone; only the flags apply.

`details` (`EncryptionDetails`) holds `method` (`aes-256`, `aes-128`, `rc4`, `unknown`), `bits`,
`permissions` (`ReadPermissions`: the levels above plus the raw `flags`, for writing the same
permissions again), `restricted` and `ownerPasswordMatched`. `repaired` is true when qpdf had to
repair the file to read it. `readSecurityState(opened, withPassword?)` is the pure part, tested on
qpdf output captured from the shipped engine (`captured.test-helpers.ts`).

## Running

| Function                                                                | Does                                                                                                                                                                                                      |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `applyEncryption(input, job, { currentPassword?, signal, onProgress })` | Encrypts (opening the input with `currentPassword` if it needs one), then `verifyEncryption`. Resolves to the new bytes.                                                                                  |
| `verifyEncryption(bytes, job)`                                          | Reopens the result: it needs the open password (or opens without one when there is none), both passwords are accepted, the cipher is AES-256 and the flags are the ones asked for. Otherwise `ToolError`. |
| `removeEncryption(input, { password?, signal, onProgress })`            | Decrypts and confirms the result is no longer encrypted. A permissions-only file needs no password.                                                                                                       |
| `securedFileName(name, action)`                                         | `report.pdf` → `report-protected.pdf`; `unlocked`, `restricted`, `password-changed`. An earlier suffix is replaced, not stacked.                                                                          |

Each run takes an optional `engine` (`SecurityEngine`, default `qpdfEngine`, which is `runQpdf` in
a worker); the tests pass one that runs the real engine in Node (`node-engine.test-helpers.ts`).
Expected failures are the qpdf helper's `ToolError`s: wrong password, password needed, damaged
file, out of memory. A protect run is one write and up to three checks; each loads a fresh engine
instance in its own worker, so memory is given back between them.
