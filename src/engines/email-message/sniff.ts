/** What a file holds, judged from its first bytes. */
export type EmailFileKind = 'eml' | 'mbox' | 'msg' | 'unknown';

/** The signature every compound file (and so every Outlook `.msg`) starts with. */
const CFB_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

/** Header names that only a message would start with; at least one must appear. */
const MESSAGE_HEADERS = new Set([
  'from',
  'to',
  'cc',
  'bcc',
  'subject',
  'date',
  'message-id',
  'received',
  'return-path',
  'delivered-to',
  'sender',
  'reply-to',
  'mime-version',
  'in-reply-to',
  'references',
  'x-mailer',
  'dkim-signature',
  'authentication-results',
  'arc-seal',
  'x-original-to',
  'thread-topic',
]);

/** How much of the start of a file is examined. */
const SNIFF_BYTES = 64 * 1024;

export function isCompoundFile(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && CFB_SIGNATURE.every((byte, index) => bytes[index] === byte);
}

/** Bytes to skip at the start: a UTF-8 byte order mark and blank lines. */
export function leadingJunk(bytes: Uint8Array): number {
  let at = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) at = 3;
  while (at < bytes.length && (bytes[at] === 0x0a || bytes[at] === 0x0d)) at += 1;
  return at;
}

function startsWithFromLine(bytes: Uint8Array, at: number): boolean {
  return (
    bytes[at] === 0x46 &&
    bytes[at + 1] === 0x72 &&
    bytes[at + 2] === 0x6f &&
    bytes[at + 3] === 0x6d &&
    bytes[at + 4] === 0x20
  );
}

/** Offset just past the end of the line that starts at `at` (or the end of the bytes). */
export function lineEnd(bytes: Uint8Array, at: number): number {
  const newline = bytes.indexOf(0x0a, at);
  return newline < 0 ? bytes.length : newline + 1;
}

/**
 * Whether the bytes from `at` open with a header block that a message would
 * have: every line up to the first blank one is a header field or the
 * continuation of one, and at least one of the fields is a message header.
 */
export function startsWithHeaders(bytes: Uint8Array, at = 0): boolean {
  const end = Math.min(bytes.length, at + SNIFF_BYTES);
  const decoder = new TextDecoder('latin1');
  let position = at;
  let sawMessageHeader = false;
  let lines = 0;
  while (position < end) {
    const next = Math.min(lineEnd(bytes, position), end);
    const line = decoder.decode(bytes.subarray(position, next)).replace(/\r?\n$/, '');
    position = next;
    if (line === '' || line === '\r') return sawMessageHeader;
    if (line.includes('\u0000')) return false;
    if (/^[ \t]/.test(line)) {
      if (lines === 0) return false;
      continue;
    }
    const field = /^([\x21-\x39\x3b-\x7e]+)[ \t]*:/.exec(line);
    if (!field) return false;
    if (MESSAGE_HEADERS.has((field[1] ?? '').toLowerCase())) sawMessageHeader = true;
    lines += 1;
  }
  // A header block longer than the window, or a message with no body at all.
  return sawMessageHeader;
}

/**
 * What kind of email file the bytes are: an Outlook `.msg` (a compound file),
 * an `.mbox` mailbox (it opens with a `From ` separator line), a single
 * `.eml` message (it opens with message headers), or `unknown`.
 */
export function detectEmailFile(bytes: Uint8Array): EmailFileKind {
  if (isCompoundFile(bytes)) return 'msg';
  const at = leadingJunk(bytes);
  if (startsWithFromLine(bytes, at)) return 'mbox';
  return startsWithHeaders(bytes, at) ? 'eml' : 'unknown';
}
