import { openPdf, pdfFileName, savePdf } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** The document information fields this tool shows, in the order it shows them. */
export const INFO_KEYS = [
  'title',
  'author',
  'subject',
  'keywords',
  'creator',
  'producer',
  'created',
  'modified',
] as const;

export type InfoKey = (typeof INFO_KEYS)[number];
export type InfoValues = Record<InfoKey, string>;

const PDF_KEYS: InfoValues = {
  title: code`Title`,
  author: code`Author`,
  subject: code`Subject`,
  keywords: code`Keywords`,
  creator: code`Creator`,
  producer: code`Producer`,
  created: code`CreationDate`,
  modified: code`ModDate`,
};

const LABELS: InfoValues = {
  title: s.title,
  author: s.author,
  subject: s.subject,
  keywords: s.keywords,
  creator: s.creator,
  producer: s.producer,
  created: s.created,
  modified: s.modified,
};

export const DATE_KEYS: readonly InfoKey[] = ['created', 'modified'];

/** Longest value accepted for one field. Readers truncate far shorter ones anyway. */
export const MAX_FIELD_LENGTH = 10_000;

export const EMPTY_VALUES: InfoValues = {
  title: '',
  author: '',
  subject: '',
  keywords: '',
  creator: '',
  producer: '',
  created: '',
  modified: '',
};

const pad = (value: number, width = 2) => String(value).padStart(width, '0');

function daysInMonth(year: number, month: number): number {
  if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

type DateParts = {
  year: number;
  month?: number;
  day?: number;
  hour?: number;
  minute?: number;
  second?: number;
  /** Minutes east of UTC; undefined when the date names no zone. */
  offset?: number;
};

function isReal(parts: DateParts): boolean {
  const { year, month, day, hour, minute, second, offset } = parts;
  if (month !== undefined && (month < 1 || month > 12)) return false;
  if (day !== undefined && (day < 1 || day > daysInMonth(year, month ?? 1))) return false;
  if (hour !== undefined && hour > 23) return false;
  if (minute !== undefined && minute > 59) return false;
  if (second !== undefined && second > 59) return false;
  return offset === undefined || Math.abs(offset) < 24 * 60;
}

/** Minutes east of UTC, or NaN when the minutes part is not a real one. */
function zoneOffset(sign: string, hours: string, minutes: string | undefined): number {
  const m = Number(minutes ?? 0);
  return m > 59 ? Number.NaN : (sign === '-' ? -1 : 1) * (Number(hours) * 60 + m);
}

const num = (text: string | undefined) => (text === undefined ? undefined : Number(text));

// D:YYYYMMDDHHmmSSOHH'mm' with everything after the year optional; real files
// also drop the apostrophes, or write Z00'00'.
const PDF_DATE =
  /^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(?:(Z)(?:00'?00'?)?|([+-])(\d{2})'?(?:(\d{2})'?)?)?$/;

function parsePdfDate(raw: string): DateParts | null {
  const match = PDF_DATE.exec(raw.trim());
  if (!match) return null;
  const [, year, month, day, hour, minute, second, zulu, sign, zoneHours, zoneMinutes] = match;
  const parts: DateParts = {
    year: Number(year),
    month: num(month),
    day: num(day),
    hour: num(hour),
    minute: num(minute),
    second: num(second),
  };
  if (zulu) parts.offset = 0;
  else if (sign && zoneHours) parts.offset = zoneOffset(sign, zoneHours, zoneMinutes);
  return isReal(parts) ? parts : null;
}

function formatOffset(offset: number, separator: string, end = ''): string {
  const sign = offset < 0 ? '-' : '+';
  const minutes = Math.abs(offset);
  return `${sign}${pad(Math.floor(minutes / 60))}${separator}${pad(minutes % 60)}${end}`;
}

/**
 * A PDF date as people write it: "D:20240301140509+01'00'" becomes
 * "2024-03-01 14:05:09 +01:00". Null when the text is not a PDF date.
 */
export function displayPdfDate(raw: string): string | null {
  const parts = parsePdfDate(raw);
  if (!parts) return null;
  let text = pad(parts.year, 4);
  if (parts.month !== undefined) text += `-${pad(parts.month)}`;
  if (parts.day !== undefined) text += `-${pad(parts.day)}`;
  if (parts.hour !== undefined) text += ` ${pad(parts.hour)}:${pad(parts.minute ?? 0)}`;
  if (parts.second !== undefined) text += `:${pad(parts.second)}`;
  if (parts.offset !== undefined) text += ` ${formatOffset(parts.offset, ':')}`;
  return text;
}

const INPUT_DATE =
  /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2})(?:(?:\s+|T)(\d{1,2}):(\d{2})(?::(\d{2}))?)?)?)?(?:\s*(?:(Z|UTC)|([+-])(\d{2}):?(\d{2})))?$/i;

/** A message for a date field that cannot be saved, or null when it can (empty included). */
export function dateProblem(key: InfoKey, text: string): string | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const match = INPUT_DATE.exec(trimmed);
  if (!match) return s.badDate(LABELS[key], trimmed);
  const [, , , , hour, , , zulu, sign] = match;
  if ((zulu || sign) && hour === undefined) return s.zoneNeedsTime(LABELS[key]);
  return toPdfDate(trimmed) === null ? s.impossibleDate(LABELS[key], trimmed) : null;
}

/**
 * "2024-03-01 14:05 +01:00" as a PDF date, "D:20240301140500+01'00'". A date
 * written with no zone is stored with none, as the format allows. Null when
 * the text is not a real date in that form.
 */
export function toPdfDate(text: string): string | null {
  const match = INPUT_DATE.exec(text.trim());
  if (!match) return null;
  const [, year, month, day, hour, minute, second, zulu, sign, zoneHours, zoneMinutes] = match;
  const parts: DateParts = {
    year: Number(year),
    month: num(month),
    day: num(day),
    hour: num(hour),
    minute: num(minute),
    second: hour === undefined ? undefined : Number(second ?? 0),
  };
  if (zulu) parts.offset = 0;
  else if (sign && zoneHours) parts.offset = zoneOffset(sign, zoneHours, zoneMinutes);
  if (parts.offset !== undefined && hour === undefined) return null;
  if (!isReal(parts)) return null;
  let out = `D:${pad(parts.year, 4)}`;
  for (const value of [parts.month, parts.day, parts.hour, parts.minute, parts.second]) {
    if (value !== undefined) out += pad(value);
  }
  if (parts.offset === 0 && zulu) out += 'Z';
  else if (parts.offset !== undefined) out += formatOffset(parts.offset, "'", "'");
  return out;
}

/** The current moment in the form the date fields use, in the device's own time zone. */
export function formatNow(now: Date = new Date()): string {
  const offset = -now.getTimezoneOffset();
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
    now.getHours(),
  )}:${pad(now.getMinutes())}:${pad(now.getSeconds())} ${formatOffset(offset, ':')}`;
}

/**
 * Every field's problem, if it has one. Given the values as read, only edited
 * fields are checked: a date the file already held in a form this tool cannot
 * read is left as it was, not refused.
 */
export function fieldProblems(values: InfoValues, original?: InfoValues): Partial<InfoValues> {
  const problems: Partial<InfoValues> = {};
  for (const key of INFO_KEYS) {
    const value = values[key];
    if (original && original[key] === value) continue;
    if (value.length > MAX_FIELD_LENGTH) problems[key] = s.tooLong(LABELS[key], MAX_FIELD_LENGTH);
    else if (DATE_KEYS.includes(key)) {
      const problem = dateProblem(key, value);
      if (problem) problems[key] = problem;
    }
  }
  return problems;
}

export type LoadedInfo = {
  values: InfoValues;
  /** Whether the document carries an XMP packet that repeats its metadata. */
  hasXmp: boolean;
  pageCount: number;
};

/** Reads a PDF's document information fields, with dates written for people. */
export async function readInfo(data: Uint8Array | ArrayBuffer): Promise<LoadedInfo> {
  const { PDFDict, PDFHexString, PDFName, PDFString } = await import('pdf-lib');
  const document = await openPdf(data);
  const info = document.context.lookup(document.context.trailerInfo.Info);
  const values = { ...EMPTY_VALUES };
  if (info instanceof PDFDict) {
    for (const key of INFO_KEYS) {
      const value = info.lookup(PDFName.of(PDF_KEYS[key]));
      if (!(value instanceof PDFString || value instanceof PDFHexString)) continue;
      const text = value.decodeText();
      values[key] = DATE_KEYS.includes(key) ? (displayPdfDate(text) ?? text) : text;
    }
  }
  return {
    values,
    hasXmp: document.catalog.has(PDFName.of(code`Metadata`)),
    pageCount: document.getPageCount(),
  };
}

/** The name the edited copy is saved under. */
export function editedName(fileName: string): string {
  return pdfFileName(fileName, s.suffix);
}

/** Whether saving now would change anything. */
export function hasChanges(info: LoadedInfo, values: InfoValues, options: Options): boolean {
  return (
    (info.hasXmp && options.removeXmp) || INFO_KEYS.some((key) => values[key] !== info.values[key])
  );
}

/**
 * Writes the fields that differ from what was read and saves a copy. A field
 * left empty is removed. Fields not edited are left exactly as they were, so
 * a date this tool cannot read survives untouched. Text is stored as UTF-16,
 * which every reader decodes, so any script works.
 */
export async function writeInfo(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  original: InfoValues,
  values: InfoValues,
  options: Options,
): Promise<{ name: string; data: Uint8Array<ArrayBuffer> }> {
  const problem = Object.values(fieldProblems(values, original))[0];
  if (problem) throw new ToolError(problem);
  const { PDFDict, PDFHexString, PDFName, PDFRef, PDFString } = await import('pdf-lib');
  const document = await openPdf(data, { name: fileName });
  const { context } = document;

  const changed = INFO_KEYS.filter((key) => values[key] !== original[key]);
  if (changed.length > 0) {
    const existing = context.lookup(context.trailerInfo.Info);
    const dict = existing instanceof PDFDict ? existing : context.obj({});
    if (dict !== existing) context.trailerInfo.Info = context.register(dict);
    for (const key of changed) {
      const name = PDFName.of(PDF_KEYS[key]);
      const value = values[key].trim();
      if (value === '') dict.delete(name);
      else if (DATE_KEYS.includes(key)) dict.set(name, PDFString.of(toPdfDate(value) ?? ''));
      else dict.set(name, PDFHexString.fromText(values[key]));
    }
  }

  if (options.removeXmp) {
    const key = PDFName.of(code`Metadata`);
    const ref = document.catalog.get(key);
    document.catalog.delete(key);
    if (ref instanceof PDFRef) context.delete(ref);
  }
  return { name: editedName(fileName), data: await savePdf(document) };
}
