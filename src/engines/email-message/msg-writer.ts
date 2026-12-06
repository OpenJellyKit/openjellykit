/*
 * A minimal Outlook `.msg` writer: enough properties for a reader to show a
 * message (subject, sender, recipients, date, bodies, transport headers and
 * attachments). It exists for samples and tests, so they can use a genuine
 * compound file built in code; it is not a full writer, and Outlook may want
 * properties it leaves out.
 */
import { code } from '@/lib/strings';
import { writeCompoundFile, type CompoundEntry } from './cfb';

export type MsgPerson = { name?: string; address: string };

export type MsgAttachmentSpec = {
  /** Written as the long file name, untouched: tests use hostile names. */
  name?: string;
  type?: string;
  bytes: Uint8Array;
  contentId?: string;
  hidden?: boolean;
};

export type MsgSpec = {
  subject?: string;
  from?: MsgPerson;
  to?: MsgPerson[];
  cc?: MsgPerson[];
  bcc?: MsgPerson[];
  date?: Date;
  text?: string;
  /** Written as PidTagHtml in UTF-8 (code page 65001). */
  html?: string;
  /** Transport headers, as a received message carries them. */
  headers?: string;
  itemClass?: string;
  attachments?: MsgAttachmentSpec[];
};

const PT_LONG = 0x0003;
const PT_BOOLEAN = 0x000b;
const PT_SYSTIME = 0x0040;

function utf16(text: string): Uint8Array {
  const out = new Uint8Array(text.length * 2);
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);
    out[index * 2] = unit & 0xff;
    out[index * 2 + 1] = unit >> 8;
  }
  return out;
}

const hex = (value: number, digits: number) =>
  value.toString(16).toUpperCase().padStart(digits, '0');

type Fixed = { id: number; type: number; value: bigint };

/** A property stream: a header of `headerBytes`, then 16 bytes per fixed property. */
function propertyStream(
  headerBytes: number,
  fixed: Fixed[],
  counts?: [number, number],
): Uint8Array {
  const out = new Uint8Array(headerBytes + fixed.length * 16);
  const view = new DataView(out.buffer);
  if (counts) {
    view.setUint32(8, counts[0], true);
    view.setUint32(12, counts[1], true);
    view.setUint32(16, counts[0], true);
    view.setUint32(20, counts[1], true);
  }
  fixed.forEach((property, index) => {
    const at = headerBytes + index * 16;
    view.setUint32(at, ((property.id << 16) | property.type) >>> 0, true);
    view.setUint32(at + 4, 0x06, true);
    view.setBigUint64(at + 8, property.value, true);
  });
  return out;
}

function fileTime(date: Date): bigint {
  return (BigInt(date.getTime()) + 11_644_473_600_000n) * 10_000n;
}

/** Builds a `.msg` file from `spec`. */
export async function buildMsg(spec: MsgSpec): Promise<Uint8Array<ArrayBuffer>> {
  const entries: CompoundEntry[] = [{ name: 'Root Entry', kind: 'root', children: [] }];
  const add = (parent: number, entry: CompoundEntry): number => {
    entries.push(entry);
    entries[parent]?.children?.push(entries.length - 1);
    return entries.length - 1;
  };
  const stream = (parent: number, name: string, bytes: Uint8Array) =>
    add(parent, { name, kind: 'stream', bytes });
  const text = (parent: number, id: number, value: string | undefined) => {
    if (value !== undefined) stream(parent, `__substg1.0_${hex(id, 4)}001F`, utf16(value));
  };
  const folder = (name: string) => add(0, { name, kind: 'storage', children: [] });

  const fixed: Fixed[] = [];
  text(0, 0x001a, spec.itemClass ?? code`IPM.Note`);
  text(0, 0x0037, spec.subject);
  text(0, 0x1000, spec.text);
  text(0, 0x007d, spec.headers);
  if (spec.from) {
    text(0, 0x0c1a, spec.from.name ?? spec.from.address);
    text(0, 0x0c1e, 'SMTP');
    text(0, 0x0c1f, spec.from.address);
    text(0, 0x5d01, spec.from.address);
  }
  if (spec.html !== undefined) {
    stream(0, '__substg1.0_10130102', new TextEncoder().encode(spec.html));
    fixed.push({ id: 0x3fde, type: PT_LONG, value: 65001n });
  }
  if (spec.date) fixed.push({ id: 0x0039, type: PT_SYSTIME, value: fileTime(spec.date) });

  folder('__nameid_version1.0');
  const people: [MsgPerson, number][] = [
    ...(spec.to ?? []).map((person): [MsgPerson, number] => [person, 1]),
    ...(spec.cc ?? []).map((person): [MsgPerson, number] => [person, 2]),
    ...(spec.bcc ?? []).map((person): [MsgPerson, number] => [person, 3]),
  ];
  people.forEach(([person, kind], index) => {
    const recipient = folder(`__recip_version1.0_#${hex(index, 8)}`);
    text(recipient, 0x3001, person.name ?? person.address);
    text(recipient, 0x3002, 'SMTP');
    text(recipient, 0x3003, person.address);
    text(recipient, 0x39fe, person.address);
    stream(
      recipient,
      '__properties_version1.0',
      propertyStream(8, [{ id: 0x0c15, type: PT_LONG, value: BigInt(kind) }]),
    );
  });
  const attachments = spec.attachments ?? [];
  attachments.forEach((attachment, index) => {
    const entry = folder(`__attach_version1.0_#${hex(index, 8)}`);
    text(entry, 0x3707, attachment.name);
    text(entry, 0x370e, attachment.type);
    text(entry, 0x3712, attachment.contentId);
    stream(entry, '__substg1.0_37010102', attachment.bytes);
    stream(
      entry,
      '__properties_version1.0',
      propertyStream(8, [
        { id: 0x3705, type: PT_LONG, value: 1n },
        { id: 0x0e21, type: PT_LONG, value: BigInt(index) },
        { id: 0x7ffe, type: PT_BOOLEAN, value: attachment.hidden ? 1n : 0n },
      ]),
    );
  });
  stream(
    0,
    '__properties_version1.0',
    propertyStream(32, fixed, [people.length, attachments.length]),
  );
  return writeCompoundFile(entries);
}
