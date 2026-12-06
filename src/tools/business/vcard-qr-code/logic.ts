import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

export type Contact = {
  firstName: string;
  lastName: string;
  organization: string;
  jobTitle: string;
  mobile: string;
  workPhone: string;
  email: string;
  website: string;
  street: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  note: string;
};

/** Escapes a vCard text value (RFC 2426): backslash, comma, semicolon and line breaks. */
export function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** A single-line value that is not free text (a phone number, an address): line breaks become spaces. */
function oneLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

/** "example.com" means the web site, so it gets the https:// a phone needs to open it. */
export function normaliseWebsite(value: string): string {
  const trimmed = oneLine(value);
  if (trimmed === '' || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed;
  return code`https://${trimmed}`;
}

/** The display name: first and last, or the organization when there is no personal name. */
export function displayName(contact: Contact): string {
  const name = [contact.firstName.trim(), contact.lastName.trim()].filter(Boolean).join(' ');
  return name || contact.organization.trim();
}

/**
 * The contact as vCard 3.0 lines, the version every phone's contacts app
 * imports. Empty fields are left out so the QR code stays as small as it can.
 */
export function vcardLines(contact: Contact): string[] {
  const name = displayName(contact);
  if (!name) throw new ToolError(s.needName);
  const email = oneLine(contact.email);
  if (email && !/^[^\s@]+@[^\s@]+$/.test(email)) throw new ToolError(s.badEmail(email));

  const lines = ['BEGIN:VCARD', 'VERSION:3.0'];
  lines.push(
    code`N:${escapeText(contact.lastName.trim())};${escapeText(contact.firstName.trim())};;;`,
  );
  lines.push(code`FN:${escapeText(name)}`);
  if (contact.organization.trim()) lines.push(code`ORG:${escapeText(contact.organization.trim())}`);
  if (contact.jobTitle.trim()) lines.push(code`TITLE:${escapeText(contact.jobTitle.trim())}`);
  if (oneLine(contact.mobile)) lines.push(code`TEL;TYPE=CELL:${oneLine(contact.mobile)}`);
  if (oneLine(contact.workPhone))
    lines.push(code`TEL;TYPE=WORK,VOICE:${oneLine(contact.workPhone)}`);
  if (email) lines.push(code`EMAIL;TYPE=INTERNET:${email}`);
  const website = normaliseWebsite(contact.website);
  if (website) lines.push(code`URL:${website}`);
  const address = [
    contact.street,
    contact.city,
    contact.region,
    contact.postalCode,
    contact.country,
  ];
  if (address.some((part) => part.trim())) {
    const parts = address.map((part) => escapeText(oneLine(part)));
    lines.push(code`ADR;TYPE=WORK:;;${parts.join(';')}`);
  }
  if (contact.note.trim()) lines.push(code`NOTE:${escapeText(contact.note.trim())}`);
  lines.push('END:VCARD');
  return lines;
}

/** The text the QR code holds: the card, unfolded, with CRLF line endings. */
export function vcardPayload(contact: Contact): string {
  return vcardLines(contact).join('\r\n');
}

const encoder = new TextEncoder();

/**
 * Folds a content line to at most 75 octets per physical line (RFC 2425),
 * never inside a UTF-8 sequence. Continuation lines start with a space.
 */
export function foldLine(line: string): string {
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    // The first line holds 75 octets; continuations hold 74 after their leading space.
    const room = parts.length === 0 ? 75 : 74;
    if (bytes + size > room) {
      parts.push(current);
      current = '';
      bytes = 0;
    }
    current += character;
    bytes += size;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

/** The .vcf file: folded lines, CRLF endings, a final line break. */
export function vcardFile(contact: Contact): string {
  return `${vcardLines(contact).map(foldLine).join('\r\n')}\r\n`;
}
