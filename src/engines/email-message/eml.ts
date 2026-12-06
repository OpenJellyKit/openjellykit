import { ToolError } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import type { Address } from 'postal-mime';
import { parseEmailDate } from './dates';
import { normaliseType, safeFileNames } from './names';
import { detectEmailFile, leadingJunk, lineEnd } from './sniff';
import { s } from './strings';
import type { EmailAddress, EmailFile, EmailHeader, EmailMessage } from './types';

/** Largest single message read, in bytes. */
export const MAX_MESSAGE_BYTES = 100 * 1024 * 1024;

/**
 * Throws the engine's error for a message of `size` bytes over
 * `MAX_MESSAGE_BYTES`. Call it with a file's size before reading the file.
 */
export function checkMessageSize(size: number): void {
  if (size > MAX_MESSAGE_BYTES) throw new ToolError(s.messageTooLarge(size, MAX_MESSAGE_BYTES));
}

/** Limits handed to the parser, so a hostile message is refused rather than followed. */
const PARSER_LIMITS = {
  maxNestingDepth: 64,
  maxHeadersSize: 2 * 1024 * 1024,
  maxPartCount: 5000,
};

const loadPostalMime = lazyLib(() => import('postal-mime'));

/** The parser's own decoders for headers: RFC 2047 encoded words and address lists. */
export async function headerDecoders() {
  const { decodeWords, addressParser } = await loadPostalMime();
  return { decodeWords, addressParser };
}

export function toAddresses(list: Address | Address[] | undefined | null): EmailAddress[] {
  if (!list) return [];
  const out: EmailAddress[] = [];
  for (const entry of Array.isArray(list) ? list : [list]) {
    if (entry.group) {
      for (const member of entry.group) {
        if (member.address || member.name)
          out.push({ name: member.name, address: member.address, group: entry.name });
      }
    } else if (entry.address || entry.name) {
      out.push({ name: entry.name, address: entry.address ?? '' });
    }
  }
  return out;
}

/** Content-ID without its angle brackets and surrounding space, or null. */
export function cleanContentId(value: string | null | undefined): string | null {
  const id = (value ?? '').trim().replace(/^<|>$/g, '').trim();
  return id || null;
}

const INLINE_IMAGE = /^image\/(?:png|jpeg|gif|webp|bmp|avif)$/;

/** Whether the HTML refers to `cid:<id>`, compared without regard to case. */
function referencedBy(html: string | null, contentId: string | null): boolean {
  if (!html || !contentId) return false;
  const lower = html.toLowerCase();
  const id = contentId.toLowerCase();
  return lower.includes(`cid:${id}`) || lower.includes(`cid:${encodeURIComponent(id)}`);
}

export type RawFile = {
  name: string | null;
  type: string;
  bytes: Uint8Array<ArrayBuffer>;
  contentId: string | null;
  message: boolean;
};

/**
 * Names the files of a message and separates the images its HTML shows by
 * Content-ID from the attachments. Names are unique across both lists.
 */
export function arrangeFiles(
  files: RawFile[],
  html: string | null,
): { attachments: EmailFile[]; inlineImages: EmailFile[] } {
  const inline = files.map(
    (file) => INLINE_IMAGE.test(file.type) && referencedBy(html, file.contentId),
  );
  const names = safeFileNames(
    files.map((file, index) => ({ name: file.name, type: file.type, inline: inline[index] })),
  );
  const attachments: EmailFile[] = [];
  const inlineImages: EmailFile[] = [];
  files.forEach((file, index) => {
    const entry: EmailFile = {
      name: names[index] ?? '',
      originalName: file.name,
      type: file.type,
      size: file.bytes.length,
      bytes: file.bytes,
      contentId: file.contentId,
      message: file.message,
    };
    (inline[index] ? inlineImages : attachments).push(entry);
  });
  return { attachments, inlineImages };
}

function boundaryOf(contentType: string | undefined): string | null {
  if (!contentType || !/^\s*multipart\//i.test(contentType)) return null;
  const match = /;\s*boundary\s*=\s*(?:"([^"]+)"|([^\s;]+))/i.exec(contentType);
  return match ? (match[1] ?? match[2] ?? null) : null;
}

/** Whether `needle` occurs in `bytes`. */
function containsBytes(bytes: Uint8Array, needle: Uint8Array): boolean {
  const first = needle[0];
  if (first === undefined) return true;
  let at = bytes.indexOf(first);
  while (at >= 0 && at + needle.length <= bytes.length) {
    let index = 1;
    while (index < needle.length && bytes[at + index] === needle[index]) index += 1;
    if (index === needle.length) return true;
    at = bytes.indexOf(first, at + 1);
  }
  return false;
}

type PostalError = Error & { code?: string };

function parserError(error: unknown): ToolError | null {
  switch ((error as PostalError | null)?.code) {
    case 'EMAXNESTINGDEPTH':
      return new ToolError(s.tooDeep, { cause: error });
    case 'EMAXHEADERSIZE':
      return new ToolError(s.headersTooLarge, { cause: error });
    case 'EMAXPARTCOUNT':
    case 'EMAXFORWARDEDADDRESSES':
      return new ToolError(s.tooManyParts, { cause: error });
    default:
      return null;
  }
}

/**
 * Reads one RFC 5322 message (an `.eml` file, or one message of a mailbox).
 * Refuses an empty file, an Outlook `.msg`, anything that does not open with
 * message headers, a message over `MAX_MESSAGE_BYTES`, and one whose structure
 * is hostile (parts nested more than 64 deep, more than 5,000 parts, more than
 * 2 MB of headers). A `From ` separator line at the start is skipped.
 */
export async function readEml(input: Uint8Array): Promise<EmailMessage> {
  if (input.length === 0) throw new ToolError(s.empty);
  checkMessageSize(input.length);
  const kind = detectEmailFile(input);
  if (kind === 'msg') throw new ToolError(s.isMsg);
  let start = leadingJunk(input);
  if (kind === 'mbox') start = lineEnd(input, start);
  const bytes = input.subarray(start);
  if (kind === 'unknown' || detectEmailFile(bytes) !== 'eml')
    throw new ToolError(s.notEmail, { detail: s.notEmailDetail });

  const { default: PostalMime, decodeWords } = await loadPostalMime();
  let email;
  try {
    email = await PostalMime.parse(bytes, {
      ...PARSER_LIMITS,
      attachmentEncoding: 'arraybuffer',
      forceRfc822Attachments: true,
    });
  } catch (error) {
    throw parserError(error) ?? error;
  }

  const headers: EmailHeader[] = email.headers.map((header) => ({
    name: header.originalKey,
    value: decodeWords(header.value),
  }));
  const rawDate = email.headers.find((header) => header.key === 'date')?.value ?? null;
  const html = email.html ?? null;
  const files: RawFile[] = email.attachments.map((attachment) => {
    const type = normaliseType(attachment.mimeType);
    const content = attachment.content;
    const bytes =
      typeof content === 'string'
        ? new TextEncoder().encode(content)
        : content instanceof ArrayBuffer
          ? new Uint8Array(content)
          : new Uint8Array(content);
    return {
      name: attachment.filename,
      type,
      bytes,
      contentId: cleanContentId(attachment.contentId),
      message: type === 'message/rfc822',
    };
  });
  const boundary = boundaryOf(email.headers.find((header) => header.key === 'content-type')?.value);
  const incomplete =
    boundary !== null && !containsBytes(bytes, new TextEncoder().encode(`--${boundary}--`));

  return {
    format: 'eml',
    subject: email.subject ?? null,
    from: toAddresses(email.from),
    sender: toAddresses(email.sender)[0] ?? null,
    replyTo: toAddresses(email.replyTo),
    to: toAddresses(email.to),
    cc: toAddresses(email.cc),
    bcc: toAddresses(email.bcc),
    date: parseEmailDate(rawDate),
    dateText: rawDate,
    messageId: email.messageId ?? null,
    headers,
    text: email.text ?? null,
    html,
    ...arrangeFiles(files, html),
    incomplete,
    richTextOnly: false,
    itemClass: null,
  };
}
