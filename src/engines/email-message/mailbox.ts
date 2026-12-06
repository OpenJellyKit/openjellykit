import { ToolError, throwIfAborted } from '@/lib/errors';
import { parseEmailDate } from './dates';
import { headerDecoders, checkMessageSize, readEml, toAddresses } from './eml';
import { createMboxSplitter, unquoteMboxMessage, type MboxMessageRange } from './mbox';
import { s } from './strings';
import type { EmailAddress, EmailMessage } from './types';

/** Most messages listed from one mailbox. */
export const MAX_MAILBOX_MESSAGES = 100_000;
/** Bytes read from the file at a time while a mailbox is split. */
export const MAILBOX_CHUNK_BYTES = 8 * 1024 * 1024;

/** One message of a mailbox: where it is, and what its headers say. */
export type MailboxEntry = {
  /** Position in the mailbox, from 0. */
  index: number;
  start: number;
  end: number;
  size: number;
  subject: string | null;
  from: EmailAddress[];
  date: string | null;
  dateText: string | null;
};

export type ScanOptions = {
  signal?: AbortSignal;
  /** Called with the fraction of the file read, from 0 to 1. */
  onProgress?: (fraction: number) => void;
  /** Stop with an error past this many messages. Default `MAX_MAILBOX_MESSAGES`. */
  maxMessages?: number;
};

/** Reads `[start, end)` of the mailbox file. */
export type ByteSource = (start: number, end: number) => Promise<Uint8Array>;

/** The header block, unfolded, as `name -> first value` (lowercase names). */
function headerFields(header: Uint8Array): Map<string, string> {
  const text = new TextDecoder('utf-8').decode(header);
  const fields = new Map<string, string>();
  let name: string | null = null;
  let value = '';
  const flush = () => {
    if (name && !fields.has(name)) fields.set(name, value.trim());
  };
  for (const line of text.split(/\r?\n/)) {
    if (line === '') break;
    if (/^[ \t]/.test(line) && name) {
      value += ` ${line.trim()}`;
      continue;
    }
    flush();
    const colon = line.indexOf(':');
    name = colon > 0 ? line.slice(0, colon).trim().toLowerCase() : null;
    value = colon > 0 ? line.slice(colon + 1) : '';
  }
  flush();
  return fields;
}

/**
 * Lists the messages of an mbox mailbox, reading it a chunk at a time through
 * `read`. Each entry has the message's place in the file and the subject,
 * sender and date from its headers; open one with `readMailboxMessage`.
 */
export async function scanMailbox(
  read: ByteSource,
  size: number,
  options: ScanOptions = {},
): Promise<MailboxEntry[]> {
  if (size === 0) throw new ToolError(s.empty);
  const limit = options.maxMessages ?? MAX_MAILBOX_MESSAGES;
  const splitter = createMboxSplitter();
  const { decodeWords, addressParser } = await headerDecoders();
  const entries: MailboxEntry[] = [];
  // Each message is summarised as soon as it is complete and its header
  // block let go, so memory follows the number of messages, not their size.
  const summarise = (ranges: MboxMessageRange[]) => {
    for (const range of ranges) {
      // A separator with nothing after it is not a message.
      if (range.end <= range.start) continue;
      const fields = headerFields(range.header);
      const subject = fields.get('subject');
      const dateText = fields.get('date') ?? null;
      const from = fields.get('from');
      entries.push({
        index: entries.length,
        start: range.start,
        end: range.end,
        size: range.end - range.start,
        subject: subject ? decodeWords(subject) : null,
        from: from ? toAddresses(addressParser(from)) : [],
        date: parseEmailDate(dateText),
        dateText,
      });
    }
  };
  for (let start = 0; start < size; start += MAILBOX_CHUNK_BYTES) {
    throwIfAborted(options.signal);
    const end = Math.min(size, start + MAILBOX_CHUNK_BYTES);
    splitter.write(await read(start, end));
    // The separator of message limit + 1 means there are too many.
    if (splitter.count > limit) throw new ToolError(s.tooManyMessages(limit));
    summarise(splitter.take());
    options.onProgress?.(end / size);
  }
  summarise(splitter.end());
  if (entries.length > limit) throw new ToolError(s.tooManyMessages(limit));
  if (entries.length === 0) throw new ToolError(s.noMessages);
  return entries;
}

/**
 * Reads one message of a mailbox from its own bytes (the file from
 * `entry.start` to `entry.end`), undoing the mailbox's ">From " quoting.
 */
export async function readMailboxMessage(bytes: Uint8Array): Promise<EmailMessage> {
  checkMessageSize(bytes.length);
  return readEml(unquoteMboxMessage(bytes));
}
