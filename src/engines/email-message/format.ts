import { code } from '@/lib/strings';
import type { EmailAddress, EmailMessage } from './types';

/**
 * An address as mail programs write it: `Name <address>`, the bare address
 * when there is no name, or the bare name when there is no address. A name
 * with characters that would be read as address syntax is quoted.
 */
export function formatAddress(address: EmailAddress): string {
  const name = address.name.trim();
  const mailbox = address.address.trim();
  if (!name) return mailbox;
  if (!mailbox) return name;
  const shown = /[",:;<>@()[\]\\]/.test(name) ? `"${name.replace(/(["\\])/g, '\\$1')}"` : name;
  return code`${shown} <${mailbox}>`;
}

/** A list of addresses, separated by commas. */
export function formatAddresses(addresses: readonly EmailAddress[]): string {
  return addresses.map(formatAddress).join(', ');
}

/** A header people look for, by field, with its value written out. */
export type KeyHeader = {
  /** The header's field name, lowercase. A tool chooses its own label for each. */
  field: 'from' | 'sender' | 'reply-to' | 'to' | 'cc' | 'bcc' | 'date' | 'message-id';
  /** Addresses as `formatAddresses` writes them; the date and id as the message wrote them. */
  value: string;
};

/**
 * The headers a reader looks for first, in the order mail programs show them,
 * leaving out those the message lacks. The sender is listed only when it
 * differs from the first From address.
 */
export function keyHeaders(message: EmailMessage): KeyHeader[] {
  const out: KeyHeader[] = [];
  const add = (field: KeyHeader['field'], value: string | null) => {
    if (value) out.push({ field, value });
  };
  add('from', formatAddresses(message.from));
  if (message.sender && message.sender.address !== message.from[0]?.address)
    add('sender', formatAddress(message.sender));
  add('reply-to', formatAddresses(message.replyTo));
  add('to', formatAddresses(message.to));
  add('cc', formatAddresses(message.cc));
  add('bcc', formatAddresses(message.bcc));
  add('date', message.dateText);
  add('message-id', message.messageId);
  return out;
}

/** Every header, one per line, unfolded, encoded words decoded. */
export function headerLines(message: EmailMessage): string {
  return message.headers.map((header) => code`${header.name}: ${header.value}`).join('\n');
}

/**
 * Which body a viewer should show first: the plain text when there is any,
 * because it can hide nothing, otherwise the HTML; `none` when there is neither.
 */
export function preferredBody(message: EmailMessage): 'text' | 'html' | 'none' {
  if (message.text?.trim()) return 'text';
  if (message.html?.trim()) return 'html';
  return message.text ? 'text' : 'none';
}

/** The distinct buffers behind a message's files, to transfer from a worker without copying. */
export function messageBuffers(message: EmailMessage): ArrayBuffer[] {
  return [
    ...new Set([...message.attachments, ...message.inlineImages].map((file) => file.bytes.buffer)),
  ];
}
