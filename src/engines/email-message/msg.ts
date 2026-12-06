import { ToolError } from '@/lib/errors';
import { mimeFromName } from '@/lib/files';
import { lazyLib } from '@/lib/lazy';
import type { FieldsData } from '@kenjiuno/msgreader';
import { parseEmailDate } from './dates';
import {
  arrangeFiles,
  cleanContentId,
  headerDecoders,
  checkMessageSize,
  toAddresses,
  type RawFile,
} from './eml';
import { normaliseType } from './names';
import { isCompoundFile, startsWithHeaders, leadingJunk } from './sniff';
import { s } from './strings';
import type { EmailAddress, EmailHeader, EmailMessage } from './types';

const loadMsgReader = lazyLib(async () => {
  // CommonJS marked as an ES module: bundlers disagree about which object is the class.
  const { default: loaded } = await import('@kenjiuno/msgreader');
  return (loaded as unknown as { default?: typeof loaded }).default ?? loaded;
});

/** Windows code pages Outlook records, as the labels TextDecoder knows them by. */
const CODE_PAGES: Record<number, string> = {
  65001: 'utf-8',
  1200: 'utf-16le',
  1201: 'utf-16be',
  20127: 'us-ascii',
  28591: 'iso-8859-1',
  28592: 'iso-8859-2',
  28595: 'iso-8859-5',
  28597: 'iso-8859-7',
  28599: 'iso-8859-9',
  28605: 'iso-8859-15',
  874: 'windows-874',
  932: 'shift_jis',
  936: 'gbk',
  949: 'euc-kr',
  950: 'big5',
  1250: 'windows-1250',
  1251: 'windows-1251',
  1252: 'windows-1252',
  1253: 'windows-1253',
  1254: 'windows-1254',
  1255: 'windows-1255',
  1256: 'windows-1256',
  1257: 'windows-1257',
  1258: 'windows-1258',
  866: 'ibm866',
  20866: 'koi8-r',
  21866: 'koi8-u',
  50220: 'iso-2022-jp',
  51932: 'euc-jp',
  54936: 'gb18030',
};

/** Bytes in a Windows code page as text; UTF-8 when the page is unknown. */
export function decodeCodePage(bytes: Uint8Array, codePage: number | undefined): string {
  const label = (codePage !== undefined && CODE_PAGES[codePage]) || 'utf-8';
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/** An unfolded header block as a list, encoded words decoded. */
function parseHeaderBlock(
  block: string | undefined,
  decodeWords: (text: string) => string,
): EmailHeader[] {
  if (!block) return [];
  const headers: EmailHeader[] = [];
  for (const line of block.split(/\r?\n/)) {
    if (line === '') continue;
    const last = headers[headers.length - 1];
    if (/^[ \t]/.test(line) && last) {
      last.value += ` ${line.trim()}`;
      continue;
    }
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    headers.push({ name: line.slice(0, colon).trim(), value: line.slice(colon + 1).trim() });
  }
  return headers.map((header) => ({ name: header.name, value: decodeWords(header.value) }));
}

function smtpOf(address: string | undefined, type: string | undefined): string {
  if (!address) return '';
  // An Exchange address ("/O=EXCHANGELABS/OU=…") is not an email address.
  return type && type.toUpperCase() === 'EX' ? '' : address;
}

function senderOf(data: FieldsData): EmailAddress[] {
  const address =
    data.senderSmtpAddress ??
    data.sentRepresentingSmtpAddress ??
    smtpOf(data.senderEmail, data.senderAddressType);
  const name = data.senderName ?? '';
  return address || name ? [{ name: name === address ? '' : name, address: address ?? '' }] : [];
}

function recipientsOf(data: FieldsData, kind: 'to' | 'cc' | 'bcc'): EmailAddress[] {
  return (data.recipients ?? [])
    .filter((recipient) => (recipient.recipType ?? 'to') === kind)
    .map((recipient) => {
      const address = recipient.smtpAddress ?? smtpOf(recipient.email, recipient.addressType);
      const name = recipient.name ?? '';
      return { name: name === address ? '' : name, address };
    })
    .filter((recipient) => recipient.address || recipient.name);
}

function firstHeader(headers: EmailHeader[], name: string): string | null {
  return headers.find((header) => header.name.toLowerCase() === name)?.value ?? null;
}

/** Copies a view into a buffer of its own, so it can be handed to a worker's caller. */
function own(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return bytes.slice();
}

/**
 * The fixed fields of a compound file header: byte order, sector size (512 or
 * 4096 bytes) and mini sector size (64 bytes), and room for at least one
 * sector after the header. The reader accepts a header that fails these and
 * returns an empty item, so they are checked first. So are the counts of
 * FAT, mini FAT and DIFAT sectors, which cannot exceed the sectors the file
 * has: the reader follows the DIFAT chain as many times as the header says,
 * and a file of a few sectors claiming two billion would loop for hours.
 */
function plausibleCompoundHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 512) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sectorShift = view.getUint16(30, true);
  if (
    view.getUint16(28, true) !== 0xfffe ||
    (sectorShift !== 9 && sectorShift !== 12) ||
    view.getUint16(32, true) !== 6 ||
    bytes.length < 512 + 2 ** sectorShift
  )
    return false;
  const sectors = Math.ceil(bytes.length / 2 ** sectorShift) - 1;
  return [44, 64, 72].every((offset) => view.getUint32(offset, true) <= sectors);
}

/**
 * Reads an Outlook `.msg` file: sender, recipients, subject, date, the
 * transport headers when the message was received, the plain-text and HTML
 * bodies, and every attachment (an attached message is offered as a `.msg`).
 * Refuses an empty file, an `.eml` message, any other file that is not a
 * compound file, and a compound file that is damaged or not an Outlook item.
 */
export async function readMsg(input: Uint8Array): Promise<EmailMessage> {
  if (input.length === 0) throw new ToolError(s.empty);
  checkMessageSize(input.length);
  if (!isCompoundFile(input)) {
    if (startsWithHeaders(input, leadingJunk(input))) throw new ToolError(s.isEml);
    throw new ToolError(s.notMsg);
  }
  if (!plausibleCompoundHeader(input)) throw new ToolError(s.damagedMsg);
  const MsgReader = await loadMsgReader();
  const { decodeWords, addressParser } = await headerDecoders();
  let reader: InstanceType<typeof MsgReader>;
  let data: FieldsData;
  try {
    reader = new MsgReader(own(input).buffer);
    data = reader.getFileData();
  } catch (error) {
    throw new ToolError(s.damagedMsg, { cause: error });
  }
  // Every Outlook item names its class; a compound file without one is
  // something else (a Word or Excel file of the old kind), or blank.
  if (data.error || data.dataType !== 'msg' || !data.messageClass) throw new ToolError(s.notMsg);

  const headers = parseHeaderBlock(data.headers, decodeWords);
  const html =
    data.bodyHtml ??
    (data.html && data.html.length > 0 ? decodeCodePage(data.html, data.internetCodepage) : null);
  const text = data.body ?? null;

  const files: RawFile[] = [];
  let unreadable = 0;
  for (const attachment of data.attachments ?? []) {
    try {
      const got = reader.getAttachment(attachment);
      const embedded = attachment.innerMsgContent === true;
      const name =
        attachment.fileName || attachment.fileNameShort || got.fileName || attachment.name || null;
      const type = embedded
        ? 'application/vnd.ms-outlook'
        : normaliseType(attachment.attachMimeTag ?? (name ? mimeFromName(name) : undefined));
      files.push({
        name: embedded && name && !/\.msg$/i.test(name) ? `${name}.msg` : name,
        type,
        bytes: own(got.content),
        contentId: cleanContentId(attachment.pidContentId),
        message: embedded,
      });
    } catch {
      unreadable += 1;
    }
  }

  const dateText =
    firstHeader(headers, 'date') ?? data.clientSubmitTime ?? data.messageDeliveryTime ?? null;
  const replyTo = firstHeader(headers, 'reply-to');
  return {
    format: 'msg',
    subject: data.subject ?? null,
    from: senderOf(data),
    sender: null,
    replyTo: replyTo ? toAddresses(addressParser(replyTo)) : [],
    to: recipientsOf(data, 'to'),
    cc: recipientsOf(data, 'cc'),
    bcc: recipientsOf(data, 'bcc'),
    date: parseEmailDate(dateText),
    dateText,
    messageId: data.messageId ?? firstHeader(headers, 'message-id'),
    headers,
    text,
    html,
    ...arrangeFiles(files, html),
    incomplete: unreadable > 0,
    richTextOnly: !text && !html && Boolean(data.compressedRtf?.length),
    itemClass: data.messageClass ?? null,
  };
}
