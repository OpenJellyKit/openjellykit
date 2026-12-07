import { base64ToBytes, bytesToBase64 } from '@/engines/base64';
import { parseXml, type XmlElement, type XmlNode } from '@/engines/xml-markup';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

/** One value of a property list, whichever format it came from. */
export type PlistValue =
  | { type: 'string'; value: string }
  | { type: 'integer'; value: bigint }
  | { type: 'real'; value: number }
  | { type: 'boolean'; value: boolean }
  /** Milliseconds since 1970-01-01 UTC. */
  | { type: 'date'; value: number }
  | { type: 'data'; value: Uint8Array }
  | { type: 'array'; value: PlistValue[] }
  /** Entries in file order. A list rather than an object, so no key can be lost or be special. */
  | { type: 'dict'; value: [string, PlistValue][] }
  | { type: 'uid'; value: bigint }
  | { type: 'null' };

export const MAX_NESTING = 512;
/** Values written out at most, counting each repeat of a shared binary object. */
export const MAX_VALUES = 1_000_000;
export const MAX_OUTPUT_CHARS = 16 * 1024 * 1024;
/** XML plists may nest up to the XML parser's limit (1000); a little room above it. */
const MAX_WRITE_DEPTH = 1024;

/** Seconds between 1970-01-01 and 2001-01-01, the epoch of binary plist dates. */
const APPLE_EPOCH_MS = 978_307_200_000;
/** The largest offset from 1970 a Date can hold. */
const MAX_DATE_MS = 8.64e15;

const BPLIST = [0x62, 0x70, 0x6c, 0x69, 0x73, 0x74]; // "bplist"

export function isBinaryPlist(bytes: Uint8Array): boolean {
  return BPLIST.every((byte, index) => bytes[index] === byte);
}

// ---------------------------------------------------------------- binary

/** Reads a binary property list (format bplist00). */
export function parseBinaryPlist(bytes: Uint8Array): { root: PlistValue; objects: number } {
  const version = String.fromCharCode(bytes[6] ?? 0x3f, bytes[7] ?? 0x3f);
  if (version !== '00') throw new ToolError(s.binaryVersion(version));
  if (bytes.length < 8 + 32 + 1) throw new ToolError(s.truncated);

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const trailer = bytes.length - 32;
  const offsetSize = bytes[trailer + 6] ?? 0;
  const refSize = bytes[trailer + 7] ?? 0;
  const count = readUint(bytes, trailer + 8, 8);
  const top = readUint(bytes, trailer + 16, 8);
  const tableStart = readUint(bytes, trailer + 24, 8);
  if (
    offsetSize < 1 ||
    offsetSize > 8 ||
    refSize < 1 ||
    refSize > 8 ||
    count < 1 ||
    top >= count ||
    tableStart < 8 ||
    tableStart + count * offsetSize > trailer
  ) {
    throw new ToolError(s.badTrailer);
  }

  const parsed = new Map<number, PlistValue>();
  const open = new Set<number>();

  function offsetOf(ref: number): number {
    const offset = readUint(bytes, tableStart + ref * offsetSize, offsetSize);
    if (offset < 8 || offset >= tableStart) throw new ToolError(s.badOffset(ref));
    return offset;
  }

  function need(ref: number, end: number) {
    if (end > tableStart) throw new ToolError(s.badOffset(ref));
  }

  /** The length that follows a marker: its low nibble, or an integer object after it. */
  function lengthAt(ref: number, marker: number, at: number): { length: number; next: number } {
    const nibble = marker & 0x0f;
    if (nibble !== 0x0f) return { length: nibble, next: at + 1 };
    const intMarker = bytes[at + 1] ?? 0;
    if (intMarker >> 4 !== 0x1 || (intMarker & 0x0f) > 3) {
      throw new ToolError(s.badMarker(hex(intMarker), ref));
    }
    const size = 1 << (intMarker & 0x0f);
    need(ref, at + 2 + size);
    return { length: readUint(bytes, at + 2, size), next: at + 2 + size };
  }

  function refsAt(ref: number, at: number, length: number): number[] {
    need(ref, at + length * refSize);
    const refs: number[] = [];
    for (let index = 0; index < length; index += 1) {
      const target = readUint(bytes, at + index * refSize, refSize);
      if (target >= count) throw new ToolError(s.badOffset(target));
      refs.push(target);
    }
    return refs;
  }

  function read(ref: number, depth: number): PlistValue {
    const done = parsed.get(ref);
    if (done) return done;
    if (open.has(ref)) throw new ToolError(s.cycle(ref));
    if (depth > MAX_NESTING) throw new ToolError(s.tooDeep(MAX_NESTING));
    open.add(ref);
    const value = decode(ref, depth);
    open.delete(ref);
    parsed.set(ref, value);
    return value;
  }

  function decode(ref: number, depth: number): PlistValue {
    const at = offsetOf(ref);
    const marker = bytes[at] ?? 0;
    const high = marker >> 4;
    const low = marker & 0x0f;
    switch (high) {
      case 0x0:
        if (marker === 0x00) return { type: 'null' };
        if (marker === 0x08) return { type: 'boolean', value: false };
        if (marker === 0x09) return { type: 'boolean', value: true };
        break;
      case 0x1: {
        if (low > 4) break;
        const size = 1 << low;
        need(ref, at + 1 + size);
        return { type: 'integer', value: readInteger(bytes, at + 1, size) };
      }
      case 0x2: {
        if (low !== 2 && low !== 3) break;
        need(ref, at + 1 + (1 << low));
        const value = low === 2 ? view.getFloat32(at + 1) : view.getFloat64(at + 1);
        return { type: 'real', value };
      }
      case 0x3: {
        if (marker !== 0x33) break;
        need(ref, at + 9);
        const ms = APPLE_EPOCH_MS + view.getFloat64(at + 1) * 1000;
        if (!Number.isFinite(ms) || Math.abs(ms) > MAX_DATE_MS) throw new ToolError(s.badDateValue);
        return { type: 'date', value: ms };
      }
      case 0x4: {
        const { length, next } = lengthAt(ref, marker, at);
        need(ref, next + length);
        return { type: 'data', value: bytes.slice(next, next + length) };
      }
      case 0x5: {
        const { length, next } = lengthAt(ref, marker, at);
        need(ref, next + length);
        return { type: 'string', value: latin1(bytes.subarray(next, next + length)) };
      }
      case 0x6: {
        const { length, next } = lengthAt(ref, marker, at);
        need(ref, next + length * 2);
        let value = '';
        for (let index = 0; index < length; index += 1) {
          value += String.fromCharCode(view.getUint16(next + index * 2));
        }
        return { type: 'string', value };
      }
      case 0x8: {
        need(ref, at + 2 + low);
        return { type: 'uid', value: readBig(bytes, at + 1, low + 1) };
      }
      case 0xa:
      case 0xc: {
        const { length, next } = lengthAt(ref, marker, at);
        const refs = refsAt(ref, next, length);
        return { type: 'array', value: refs.map((target) => read(target, depth + 1)) };
      }
      case 0xd: {
        const { length, next } = lengthAt(ref, marker, at);
        const keys = refsAt(ref, next, length);
        const values = refsAt(ref, next + length * refSize, length);
        const entries: [string, PlistValue][] = keys.map((keyRef, index) => {
          const key = read(keyRef, depth + 1);
          if (key.type !== 'string') throw new ToolError(s.keyNotString(ref));
          return [key.value, read(values[index] ?? 0, depth + 1)];
        });
        return { type: 'dict', value: entries };
      }
    }
    throw new ToolError(s.badMarker(hex(marker), ref));
  }

  return { root: read(top, 0), objects: count };
}

function readUint(bytes: Uint8Array, at: number, size: number): number {
  let value = 0;
  for (let index = 0; index < size; index += 1) {
    value = value * 256 + (bytes[at + index] ?? 0);
  }
  // Beyond 2^53 the figure is no longer exact; any such offset or count is impossible anyway.
  return Number.isSafeInteger(value) ? value : Number.MAX_SAFE_INTEGER;
}

function readBig(bytes: Uint8Array, at: number, size: number): bigint {
  let value = 0n;
  for (let index = 0; index < size; index += 1) {
    value = (value << 8n) | BigInt(bytes[at + index] ?? 0);
  }
  return value;
}

/** 1, 2 and 4-byte integers are unsigned; 8 and 16-byte ones are two's complement. */
function readInteger(bytes: Uint8Array, at: number, size: number): bigint {
  const unsigned = readBig(bytes, at, size);
  return size >= 8 ? BigInt.asIntN(size * 8, unsigned) : unsigned;
}

function latin1(bytes: Uint8Array): string {
  let text = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return text;
}

function hex(byte: number): string {
  return code`0x${byte.toString(16).padStart(2, '0').toUpperCase()}`;
}

// ---------------------------------------------------------------- XML

/** Reads an XML property list. */
export function parseXmlPlist(text: string): PlistValue {
  const result = parseXml(text);
  if (!result.ok) throw new ToolError(s.notXml);
  const root = result.document.root;
  if (root.name !== 'plist') {
    // A bare value element is read too: some tools write a fragment without the wrapper.
    if (!VALUE_ELEMENTS.has(root.name)) throw new ToolError(s.badRoot(root.name));
    return readElement(root);
  }
  const values = elementsOf(root);
  if (values.length === 0) throw new ToolError(s.noValue);
  if (values.length > 1) throw new ToolError(s.manyValues);
  return readElement(values[0] as XmlElement);
}

const VALUE_ELEMENTS = new Set([
  'dict',
  'array',
  'string',
  'integer',
  'real',
  'true',
  'false',
  'date',
  'data',
]);

function elementsOf(element: XmlElement): XmlElement[] {
  return element.children.filter((node): node is XmlElement => node.kind === 'element');
}

function textOf(element: XmlElement): string {
  let text = '';
  for (const node of element.children) {
    if (node.kind === 'element') throw new ToolError(s.childElement(element.name));
    text += textNode(node);
  }
  return text;
}

function textNode(node: Exclude<XmlNode, XmlElement>): string {
  if (node.kind === 'cdata') return node.raw.slice(9, -3);
  if (node.kind === 'text') return decodeEntities(node.raw);
  return '';
}

const ENTITY = /&(?:#(\d+)|#x([0-9a-fA-F]+)|(amp|lt|gt|quot|apos));/g;
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeEntities(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(ENTITY, (whole, dec: string | undefined, hexa: string | undefined, name?: string) => {
      if (name) return NAMED[name] ?? whole;
      const point = dec ? Number.parseInt(dec, 10) : Number.parseInt(hexa ?? '', 16);
      return point <= 0x10ffff ? String.fromCodePoint(point) : whole;
    });
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/;

function readElement(element: XmlElement): PlistValue {
  switch (element.name) {
    case 'dict': {
      const children = elementsOf(element);
      if (children.length % 2 !== 0) throw new ToolError(s.oddDict);
      const entries: [string, PlistValue][] = [];
      for (let index = 0; index < children.length; index += 2) {
        const key = children[index] as XmlElement;
        if (key.name !== 'key') throw new ToolError(s.keyExpected(key.name));
        entries.push([textOf(key), readElement(children[index + 1] as XmlElement)]);
      }
      return { type: 'dict', value: entries };
    }
    case 'array':
      return { type: 'array', value: elementsOf(element).map(readElement) };
    case 'string':
      return { type: 'string', value: textOf(element) };
    case 'integer': {
      const text = textOf(element).trim();
      if (/^[+-]?\d+$/.test(text)) return { type: 'integer', value: BigInt(text) };
      const hexa = /^([+-]?)0x([0-9a-f]+)$/i.exec(text);
      if (hexa) {
        const magnitude = BigInt(code`0x${hexa[2] ?? '0'}`);
        return { type: 'integer', value: hexa[1] === '-' ? -magnitude : magnitude };
      }
      throw new ToolError(s.badInteger(text));
    }
    case 'real':
      return { type: 'real', value: readReal(textOf(element).trim()) };
    case 'true':
    case 'false':
      return { type: 'boolean', value: element.name === 'true' };
    case 'date': {
      const text = textOf(element).trim();
      const match = DATE.exec(text);
      if (!match) throw new ToolError(s.badDate(text));
      const [, year, month, day, hour, minute, second] = match.map(Number) as number[];
      // Date.UTC reads years 0 to 99 as 1900 to 1999; setUTCFullYear does not.
      const check = new Date(0);
      check.setUTCFullYear(year!, month! - 1, day!);
      check.setUTCHours(hour!, minute!, second!, 0);
      const ms = check.getTime();
      if (
        check.getUTCMonth() !== month! - 1 ||
        check.getUTCDate() !== day! ||
        hour! > 23 ||
        minute! > 59 ||
        second! > 59
      ) {
        throw new ToolError(s.badDate(text));
      }
      return { type: 'date', value: ms };
    }
    case 'data': {
      try {
        return { type: 'data', value: base64ToBytes(textOf(element)) };
      } catch {
        throw new ToolError(s.badData);
      }
    }
  }
  throw new ToolError(s.unknownElement(element.name));
}

function readReal(text: string): number {
  const lower = text.toLowerCase();
  if (lower === 'nan') return Number.NaN;
  if (/^[+]?inf(inity)?$/.test(lower)) return Number.POSITIVE_INFINITY;
  if (/^-inf(inity)?$/.test(lower)) return Number.NEGATIVE_INFINITY;
  if (!/^[+-]?(\d+(?:\.\d*)?|\.\d+)(e[+-]?\d+)?$/i.test(text)) throw new ToolError(s.badReal(text));
  return Number(text);
}

// ---------------------------------------------------------------- writing

/** Counts values written and characters produced, and stops hostile expansion. */
class Budget {
  values = 0;
  chars = 0;
  nulls = 0;
  uids = 0;
  bigIntegers = 0;
  nonFinite = 0;

  tick(depth: number) {
    // Shared binary objects can make a path longer than any one parse checked.
    if (depth > MAX_WRITE_DEPTH) throw new ToolError(s.tooDeep(MAX_WRITE_DEPTH));
    this.values += 1;
    if (this.values > MAX_VALUES) throw new ToolError(s.tooLarge);
  }

  add(parts: string[], text: string) {
    this.chars += text.length;
    if (this.chars > MAX_OUTPUT_CHARS) throw new ToolError(s.tooLarge);
    parts.push(text);
  }
}

export type Written = { text: string; budget: Budget };

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function isoDate(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function formatReal(value: number): string {
  if (Number.isNaN(value)) return 'nan';
  if (value === Number.POSITIVE_INFINITY) return '+infinity';
  if (value === Number.NEGATIVE_INFINITY) return '-infinity';
  return String(value);
}

const XML_HEAD = code`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
`;

/** Writes a value as an XML property list, in the layout Apple's tools use (tabs). */
export function toXmlPlist(root: PlistValue): Written {
  const budget = new Budget();
  const parts: string[] = [];
  budget.add(parts, XML_HEAD);

  function write(value: PlistValue, indent: string) {
    budget.tick(indent.length);
    switch (value.type) {
      case 'dict':
        if (value.value.length === 0) return budget.add(parts, code`${indent}<dict/>\n`);
        budget.add(parts, code`${indent}<dict>\n`);
        for (const [key, item] of value.value) {
          budget.add(parts, code`${indent}\t<key>${escapeXml(key)}</key>\n`);
          write(item, indent + '\t');
        }
        return budget.add(parts, code`${indent}</dict>\n`);
      case 'array':
        if (value.value.length === 0) return budget.add(parts, code`${indent}<array/>\n`);
        budget.add(parts, code`${indent}<array>\n`);
        for (const item of value.value) write(item, indent + '\t');
        return budget.add(parts, code`${indent}</array>\n`);
      case 'string':
        return budget.add(parts, code`${indent}<string>${escapeXml(value.value)}</string>\n`);
      case 'integer':
        return budget.add(parts, code`${indent}<integer>${value.value.toString()}</integer>\n`);
      case 'real':
        return budget.add(parts, code`${indent}<real>${formatReal(value.value)}</real>\n`);
      case 'boolean':
        return budget.add(parts, code`${indent}<${value.value ? 'true' : 'false'}/>\n`);
      case 'date':
        return budget.add(parts, code`${indent}<date>${isoDate(value.value)}</date>\n`);
      case 'data': {
        const base64 = bytesToBase64(value.value);
        if (base64.length <= 68) return budget.add(parts, code`${indent}<data>${base64}</data>\n`);
        budget.add(parts, code`${indent}<data>\n`);
        for (let at = 0; at < base64.length; at += 68) {
          budget.add(parts, code`${indent}${base64.slice(at, at + 68)}\n`);
        }
        return budget.add(parts, code`${indent}</data>\n`);
      }
      case 'uid':
        budget.uids += 1;
        return budget.add(
          parts,
          code`${indent}<dict>\n${indent}\t<key>CF$UID</key>\n${indent}\t<integer>${value.value.toString()}</integer>\n${indent}</dict>\n`,
        );
      case 'null':
        budget.nulls += 1;
        return budget.add(parts, code`${indent}<string></string>\n`);
    }
  }

  write(root, '');
  budget.add(parts, code`</plist>\n`);
  return { text: parts.join(''), budget };
}

/**
 * Writes a value as JSON, two spaces deep. Dates become ISO 8601 strings, data
 * Base64 strings and UIDs {"CF$UID": n} objects. Integers are written in full.
 */
export function toJson(root: PlistValue): Written {
  const budget = new Budget();
  const parts: string[] = [];

  function write(value: PlistValue, indent: string) {
    budget.tick(indent.length / 2);
    const inner = indent + '  ';
    switch (value.type) {
      case 'dict': {
        if (value.value.length === 0) return budget.add(parts, '{}');
        budget.add(parts, '{\n');
        value.value.forEach(([key, item], index) => {
          budget.add(parts, code`${inner}${JSON.stringify(key)}: `);
          write(item, inner);
          budget.add(parts, index < value.value.length - 1 ? ',\n' : '\n');
        });
        return budget.add(parts, code`${indent}}`);
      }
      case 'array': {
        if (value.value.length === 0) return budget.add(parts, '[]');
        budget.add(parts, '[\n');
        value.value.forEach((item, index) => {
          budget.add(parts, inner);
          write(item, inner);
          budget.add(parts, index < value.value.length - 1 ? ',\n' : '\n');
        });
        return budget.add(parts, code`${indent}]`);
      }
      case 'string':
        return budget.add(parts, JSON.stringify(value.value));
      case 'integer':
        if (!Number.isSafeInteger(Number(value.value))) budget.bigIntegers += 1;
        return budget.add(parts, value.value.toString());
      case 'real':
        if (!Number.isFinite(value.value)) {
          budget.nonFinite += 1;
          return budget.add(parts, 'null');
        }
        return budget.add(parts, JSON.stringify(value.value));
      case 'boolean':
        return budget.add(parts, value.value ? 'true' : 'false');
      case 'date':
        return budget.add(parts, JSON.stringify(isoDate(value.value)));
      case 'data':
        return budget.add(parts, JSON.stringify(bytesToBase64(value.value)));
      case 'uid':
        budget.uids += 1;
        return budget.add(parts, code`{ "CF$UID": ${value.value.toString()} }`);
      case 'null':
        return budget.add(parts, 'null');
    }
  }

  write(root, '');
  budget.add(parts, '\n');
  return { text: parts.join(''), budget };
}
