import {
  buildMsg,
  checkMessageSize,
  detectEmailFile,
  formatAddresses,
  keyHeaders,
  readEml,
  readMailboxMessage,
  readMsg,
  scanMailbox,
  type EmailMessage,
  type KeyHeader,
  type MailboxEntry,
} from '@/engines/email-message';
import { baseName } from '@/lib/files';
import type { Readout, ReadoutRow } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

/** What a dropped file turned out to be. */
export type Opened =
  { kind: 'message'; message: EmailMessage } | { kind: 'mailbox'; entries: MailboxEntry[] };

/** How much of a file is examined to tell what it is. */
const SNIFF_BYTES = 64 * 1024;

/** The item type of an ordinary Outlook message, which is not worth a row of its own. */
const PLAIN_OUTLOOK_MESSAGE = code`ipm.note`;

async function readSlice(file: Blob, start: number, end: number): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(start, end).arrayBuffer());
}

/**
 * Opens an `.eml`, `.mbox` or Outlook `.msg` file, told apart by content, not
 * by name. A mailbox is listed (read a chunk at a time, so its size does not
 * matter) unless it holds a single message, which is opened at once; a
 * message is read whole, up to the engine's size limit.
 */
export async function openEmailFile(
  file: Blob,
  onProgress?: (fraction: number) => void,
): Promise<Opened> {
  const head = await readSlice(file, 0, SNIFF_BYTES);
  const kind = detectEmailFile(head);
  if (kind === 'msg') {
    // Refused before the whole file is read.
    checkMessageSize(file.size);
    return { kind: 'message', message: await readMsg(await readSlice(file, 0, file.size)) };
  }
  if (kind === 'mbox') {
    const entries = await scanMailbox((start, end) => readSlice(file, start, end), file.size, {
      onProgress,
    });
    const [only] = entries;
    if (entries.length === 1 && only)
      return { kind: 'message', message: await openMailboxEntry(file, only) };
    return { kind: 'mailbox', entries };
  }
  // Refused before the whole file is read; readEml gives the reason for anything else.
  checkMessageSize(file.size);
  return {
    kind: 'message',
    message: await readEml(kind === 'eml' ? await readSlice(file, 0, file.size) : head),
  };
}

/** The Outlook sample: a genuine `.msg` file, built in code from this tool's words. */
export async function sampleMsg(): Promise<Uint8Array<ArrayBuffer>> {
  return buildMsg({
    subject: s.outlookSampleSubject,
    from: { name: s.outlookSampleFrom, address: code`priya.raman@finance.example` },
    to: [{ name: s.outlookSampleTo, address: code`dan.okoro@studio.example` }],
    cc: [{ name: s.outlookSampleCc, address: code`desk@finance.example` }],
    date: new Date(Date.UTC(2026, 11, 3, 9, 15)),
    text: s.outlookSampleText,
    html: s.outlookSampleHtml,
    attachments: [
      {
        name: s.outlookSampleCsvName,
        type: code`text/csv`,
        bytes: new TextEncoder().encode(s.outlookSampleCsv),
      },
    ],
  });
}

/** Reads one message of a mailbox from the file. */
export async function openMailboxEntry(
  file: Blob,
  entry: Pick<MailboxEntry, 'start' | 'end'>,
): Promise<EmailMessage> {
  checkMessageSize(entry.end - entry.start);
  return readMailboxMessage(await readSlice(file, entry.start, entry.end));
}

/** Mailbox entries whose sender or subject contains the query, ignoring case. */
export function filterEntries(entries: MailboxEntry[], query: string): MailboxEntry[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return entries;
  return entries.filter((entry) =>
    `${entry.subject ?? ''}\n${formatAddresses(entry.from)}`.toLocaleLowerCase().includes(needle),
  );
}

/** An ISO instant in the reader's time zone (or the one given), as "Dec 7, 2026, 4:40 PM". */
export function formatSent(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(iso));
}

const LABELS: Record<KeyHeader['field'], string> = {
  from: s.from,
  sender: s.sender,
  'reply-to': s.replyTo,
  to: s.to,
  cc: s.cc,
  bcc: s.bcc,
  date: s.date,
  'message-id': s.messageId,
};

/**
 * The headers people look for, as a readout. An Outlook item that is not a
 * plain message also says what it is.
 */
export function headerReadout(message: EmailMessage, timeZone?: string): Readout {
  const rows: ReadoutRow[] = keyHeaders(message).map((header) => {
    if (header.field === 'date') {
      return message.date
        ? {
            label: LABELS.date,
            value: formatSent(message.date, timeZone),
            hint: message.format === 'msg' ? s.asRecorded(header.value) : s.asWritten(header.value),
          }
        : { label: LABELS.date, value: header.value, hint: s.unreadableDate };
    }
    const id = header.field === 'message-id';
    return { label: LABELS[header.field], value: header.value, mono: id, copy: !id };
  });
  const itemClass = message.format === 'msg' ? message.itemClass?.trim() : undefined;
  if (itemClass && itemClass.toLowerCase() !== PLAIN_OUTLOOK_MESSAGE) {
    rows.push({ label: s.itemType, value: itemClass, mono: true });
  }
  return { sections: rows.length > 0 ? [{ kind: 'rows', rows }] : [] };
}

/** The name of the ZIP that holds every file of a message opened from `fileName`. */
export function zipName(fileName: string): string {
  return s.zipName(baseName(fileName) || code`message`);
}
