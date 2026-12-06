# email-message

Email files read into one model: `.eml` messages and `.mbox` mailboxes (through `postal-mime`) and
Outlook `.msg` files (through `@kenjiuno/msgreader`), with safe attachment names and the facts a
viewer needs about the HTML body. Both libraries load on first use. Reading runs anywhere (page,
worker, Node); `secureEmailHtml` needs a DOM. Import from `@/engines/email-message`. Used by
`files/eml-viewer` and `files/outlook-msg-viewer`.

## The model

`EmailMessage`: `format` (`eml`/`msg`), `subject`, `from`, `sender`, `replyTo`, `to`, `cc`, `bcc`
(`EmailAddress[]`: `{ name, address, group? }`, groups flattened), `date` (ISO 8601 in UTC, or
null), `dateText` (as written), `messageId`, `headers` (every header in order, encoded words
decoded; a `.msg` has them only if it was received), `text`, `html` (as the sender wrote it:
hostile), `attachments` and `inlineImages` (`EmailFile[]`), `incomplete`, `richTextOnly` (a `.msg`
whose only body is compressed RTF, not converted) and `itemClass` (`IPM.Note`…, `.msg` only).

`EmailFile`: `name` (safe and distinct within the message), `originalName` (untrusted, show as text
only), `type` (normalised MIME type), `size` (the real byte count; declared sizes are never used),
`bytes` (a buffer of its own, transferable), `contentId`, `message` (an attached `.eml`/`.msg`).
An image is inline when it is a raster image whose Content-ID the HTML refers to as `cid:`.

## Reading

| Function                           | Does                                                                                                                                                                                                                                                              |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `detectEmailFile(bytes)`           | `'msg'` (compound file), `'mbox'` (opens with a `From ` line), `'eml'` (opens with message headers) or `'unknown'`, from the first 64 KB.                                                                                                                         |
| `readEml(bytes)`                   | One RFC 5322 message. Skips a BOM and a leading `From ` line. Refuses empty, non-email, `.msg`, over `MAX_MESSAGE_BYTES` (100 MB), nesting over 64, over 5,000 parts, over 2 MB of headers. Attached messages are kept as `.eml` files, not inlined.              |
| `readMsg(bytes)`                   | One Outlook item. Refuses empty, `.eml`, non-compound and damaged files. An attached message is offered as a `.msg`; an unreadable attachment is left out and sets `incomplete`. HTML in PidTagHtml is decoded in its code page (`decodeCodePage`).               |
| `scanMailbox(read, size, options)` | Lists an mbox mailbox, reading it `MAILBOX_CHUNK_BYTES` (8 MB) at a time through `read(start, end)`: `MailboxEntry[]` with `start`, `end`, `size`, `subject`, `from`, `date`. `onProgress(fraction)`, `signal`, `maxMessages` (default 100,000).                  |
| `readMailboxMessage(bytes)`        | One message of a mailbox, from `entry.start` to `entry.end`, with its `>From ` quoting undone.                                                                                                                                                                    |
| `createMboxSplitter()`             | The splitter under `scanMailbox`: `write(chunk)`, `take()` (messages finished since the last call, then forgotten), `end()` → the rest as `{ start, end, envelope, header }[]`. A `From ` line separates messages when it opens the file or follows a blank line. |
| `unquoteMboxMessage(bytes)`        | Removes one `>` from lines starting `>From `, `>>From `… (the mboxrd rule; for mboxo files a line that really began `>From ` loses its `>`).                                                                                                                      |
| `parseEmailDate(text)`             | An RFC 5322 date (or ISO 8601 with a zone) as an ISO instant, parsed by hand so every browser agrees. Null when it is not a date.                                                                                                                                 |

Errors are `ToolError`s with the engine's own words ("That is not an email file.", "This Outlook
message file is damaged or incomplete, so it cannot be read.", …).

## Names

`safeFileNames(files)` names a message's files: `cleanFileName` (last path segment only; control,
invisible and bidirectional characters removed; `<>:"/\|?*` become `_`; leading dots and trailing
dots and spaces removed; Windows device names and `__proto__`/`constructor`/`prototype` get a
leading `_`; at most `MAX_NAME_LENGTH` characters, extension kept), then `attachment-<n>.<ext>` or
`image-<n>.<ext>` (`extensionForType`) when nothing is left, then duplicates made distinct without
regard to case (`uniqueNames` from `@/lib/files`). `normaliseType` turns a Content-Type into a
lowercase `type/subtype` or `application/octet-stream`.

## HTML

`secureEmailHtml(html, inlineImages, parse?)` parses the HTML inertly and removes every reference to
anything outside the message: remote, protocol-relative and relative images, `srcset`, `background`
attributes, `<style>` blocks and `style` attributes, linked stylesheets, media, frames, objects,
forms, scripts, `base` and `meta`, and presentational colours (so text reads in both themes). It
also removes what would tie the message to the page around it: `class`, `id`, `name`, `tabindex`,
`accesskey`, `autofocus`, `popover`, `role` and `aria-*` attributes, and image maps.
`cid:` images become `data:` URLs of the message's own bytes; other images are replaced by their
alternative text. The output is parsed again and cleaned again if anything reappears. It returns the
HTML and the facts: `blockedImages`, `trackingPixels` (2 px or smaller, or hidden), `blockedStyles`,
`blockedOther`, `inlineImages`, `links` (`{ href, text, host, mismatch }`, at most `MAX_LINKS`) and
`linkCount`, and `mismatchedLinks` (of all the links, not only the listed ones). `mismatch` (`isMismatchedLink`) is true when a link's text is itself an address on a
different site from the one it opens. Every link gets its address as a `title`. The result must
still be shown only through `<SafeHtml>`.

## Formatting and writing

`formatAddress(address)` / `formatAddresses(list)`: `Name <address>` as mail programs write it.
`buildMsg(spec)` writes a minimal `.msg` (subject, sender, recipients, date, text and HTML bodies,
transport headers, attachments with Content-ID and hidden flag) for samples and tests; it is not a
full Outlook writer. The compound file around it is written by the engine's own `cfb.ts` (version
3, 512-byte sectors, up to about 7 MB), not by a private module of the reader's package.
