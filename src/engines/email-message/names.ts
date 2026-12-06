import { code } from '@/lib/strings';
import { extensionOf, uniqueNames } from '@/lib/files';

/** Longest name kept, in characters, extension included. */
export const MAX_NAME_LENGTH = 180;

/*
 * Control characters (C0, DEL, C1), the bidirectional overrides and isolates
 * that let "invoice" + U+202E + "txt.exe" read as "invoiceexe.txt", zero-width and
 * other invisible format characters, and the line and paragraph separators.
 */
const INVISIBLE =
  /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g;
/** Characters Windows refuses in a name; also the two path separators. */
const FORBIDDEN = /[<>:"/\\|?*]/g;
/** Names Windows reserves for devices, with or without an extension. */
const RESERVED = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(?:\..*)?$/i;
/** Names that are special as object keys in the code that zips files. */
const SPECIAL_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const EXTENSIONS: Record<string, string> = {
  'text/plain': 'txt',
  'text/html': 'html',
  'text/calendar': 'ics',
  'text/csv': 'csv',
  'text/vcard': 'vcf',
  'text/x-vcard': 'vcf',
  'message/rfc822': 'eml',
  'application/vnd.ms-outlook': 'msg',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'application/json': 'json',
  'application/ics': 'ics',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
  'audio/mpeg': 'mp3',
  'video/mp4': 'mp4',
};

/** The usual extension for a MIME type, without the dot; `bin` when there is none. */
export function extensionForType(type: string): string {
  return EXTENSIONS[type] ?? 'bin';
}

/**
 * Lowercase `type/subtype` from a Content-Type value, or
 * `application/octet-stream` when it is missing or malformed.
 */
export function normaliseType(value: string | null | undefined): string {
  const type = (value ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  return /^[a-z0-9][a-z0-9!#$&^_.+-]{0,126}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,126}$/.test(type)
    ? type
    : 'application/octet-stream';
}

function truncate(name: string): string {
  const characters = Array.from(name);
  if (characters.length <= MAX_NAME_LENGTH) return name;
  const extension = extensionOf(name);
  const keep =
    extension && extension.length <= 16 ? name.slice(name.length - extension.length - 1) : '';
  const stem = characters.slice(0, MAX_NAME_LENGTH - Array.from(keep).length).join('');
  return `${stem.replace(/[ .]+$/, '')}${keep}`;
}

/**
 * Turns an untrusted name into one that is safe to save under, or returns null
 * when nothing usable is left.
 *
 * Only the last path segment is kept; control, invisible and bidirectional
 * characters are dropped; characters Windows refuses become "_"; leading dots
 * and spaces and trailing dots and spaces go; device names (`CON`, `NUL.txt`)
 * and names special to JavaScript objects (`__proto__`) get a leading "_".
 */
export function cleanFileName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const segments = raw.normalize('NFC').split(/[/\\]/);
  let name = (segments[segments.length - 1] ?? '')
    .replace(INVISIBLE, '')
    .replace(FORBIDDEN, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[ .]+/, '')
    .replace(/[ .]+$/, '');
  if (!name || /^_+$/.test(name)) return null;
  if (RESERVED.test(name) || SPECIAL_KEYS.has(name.toLowerCase())) name = `_${name}`;
  return truncate(name);
}

/**
 * Safe, distinct names for the files of one message, in order. A file whose
 * name is unusable is called `attachment-<n>.<ext>` (`image-<n>` for an
 * inline image), with the extension its type usually has.
 */
export function safeFileNames(
  files: { name: string | null; type: string; inline?: boolean }[],
): string[] {
  const named = files.map((file, index) => {
    const clean = cleanFileName(file.name);
    if (clean) return clean;
    const extension = extensionForType(file.type);
    return file.inline
      ? code`image-${index + 1}.${extension}`
      : code`attachment-${index + 1}.${extension}`;
  });
  return uniqueNames(named);
}
