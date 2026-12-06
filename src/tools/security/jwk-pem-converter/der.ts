/**
 * The small part of ASN.1 DER that key files use: reading a tree of
 * tag-length-value elements, and writing the handful of types a key needs.
 * Pure and synchronous.
 */
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export const TAG = {
  integer: 0x02,
  bitString: 0x03,
  octetString: 0x04,
  null: 0x05,
  oid: 0x06,
  sequence: 0x30,
  context0: 0xa0,
  context1: 0xa1,
} as const;

export type Element = {
  tag: number;
  /** The value bytes, without tag and length. */
  content: Uint8Array;
};

/** Reads one element at `offset`. Returns it and the offset just past it. */
export function readElement(bytes: Uint8Array, offset = 0): { element: Element; end: number } {
  const tag = bytes[offset];
  const first = bytes[offset + 1];
  if (tag === undefined || first === undefined) throw new ToolError(s.badDer);
  if ((tag & 0x1f) === 0x1f) throw new ToolError(s.badDer);
  let length = first;
  let start = offset + 2;
  if (first & 0x80) {
    const count = first & 0x7f;
    // 0x80 is BER's indefinite length, which DER forbids; more than 4 bytes is no real key.
    if (count === 0 || count > 4) throw new ToolError(s.badDer);
    length = 0;
    for (let index = 0; index < count; index += 1) {
      const byte = bytes[start + index];
      if (byte === undefined) throw new ToolError(s.badDer);
      length = length * 256 + byte;
    }
    start += count;
  }
  const end = start + length;
  if (end > bytes.length) throw new ToolError(s.badDer);
  return { element: { tag, content: bytes.subarray(start, end) }, end };
}

/** Reads the whole input as exactly one element. */
export function readOne(bytes: Uint8Array): Element {
  const { element, end } = readElement(bytes);
  if (end !== bytes.length) throw new ToolError(s.badDer);
  return element;
}

/**
 * The children of a constructed element (SEQUENCE, [0]…). One level only:
 * callers descend into what they expect, so deep nesting cannot recurse.
 */
export function children(element: Element): Element[] {
  const out: Element[] = [];
  let offset = 0;
  while (offset < element.content.length) {
    const { element: child, end } = readElement(element.content, offset);
    out.push(child);
    offset = end;
  }
  return out;
}

export function expectTag(element: Element | undefined, tag: number): Element {
  if (!element || element.tag !== tag) throw new ToolError(s.badDer);
  return element;
}

/** An INTEGER's magnitude as unsigned big-endian bytes, without leading zeros. */
export function readUnsigned(element: Element | undefined): Uint8Array {
  const { content } = expectTag(element, TAG.integer);
  if (content.length === 0) throw new ToolError(s.badDer);
  if ((content[0] ?? 0) & 0x80) throw new ToolError(s.badDer);
  let start = 0;
  while (start < content.length - 1 && content[start] === 0) start += 1;
  return content.subarray(start);
}

/** A small INTEGER (a version number). */
export function readSmall(element: Element | undefined): number {
  const bytes = readUnsigned(element);
  if (bytes.length > 4) throw new ToolError(s.badDer);
  return bytes.reduce((value, byte) => value * 256 + byte, 0);
}

export function readOid(element: Element | undefined): string {
  const { content } = expectTag(element, TAG.oid);
  if (content.length === 0) throw new ToolError(s.badDer);
  const parts: number[] = [];
  let value = 0;
  for (const byte of content) {
    value = value * 128 + (byte & 0x7f);
    if (value > Number.MAX_SAFE_INTEGER / 128) throw new ToolError(s.badDer);
    if (!(byte & 0x80)) {
      parts.push(value);
      value = 0;
    }
  }
  if ((content[content.length - 1] ?? 0) & 0x80) throw new ToolError(s.badDer);
  const [head = 0, ...rest] = parts;
  const first = head < 80 ? Math.floor(head / 40) : 2;
  return [first, head - first * 40, ...rest].join('.');
}

/** A BIT STRING's bytes. Keys always use whole bytes. */
export function readBitString(element: Element | undefined): Uint8Array {
  const { content } = expectTag(element, TAG.bitString);
  if (content[0] !== 0) throw new ToolError(s.badDer);
  return content.subarray(1);
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function encodeLength(length: number): Uint8Array {
  if (length < 0x80) return Uint8Array.of(length);
  const bytes: number[] = [];
  for (let rest = length; rest > 0; rest = Math.floor(rest / 256)) bytes.unshift(rest & 0xff);
  return Uint8Array.of(0x80 | bytes.length, ...bytes);
}

export function tlv(tag: number, ...content: Uint8Array[]): Uint8Array {
  const body = concat(content);
  return concat([Uint8Array.of(tag), encodeLength(body.length), body]);
}

export const sequence = (...items: Uint8Array[]) => tlv(TAG.sequence, ...items);
export const octetString = (bytes: Uint8Array) => tlv(TAG.octetString, bytes);
export const bitString = (bytes: Uint8Array) => tlv(TAG.bitString, Uint8Array.of(0), bytes);
export const derNull = () => tlv(TAG.null);

/** An INTEGER from unsigned big-endian bytes, in DER's minimal form. */
export function unsigned(bytes: Uint8Array): Uint8Array {
  let start = 0;
  while (start < bytes.length - 1 && bytes[start] === 0) start += 1;
  const trimmed = bytes.length === 0 ? Uint8Array.of(0) : bytes.subarray(start);
  const pad = (trimmed[0] ?? 0) & 0x80 ? Uint8Array.of(0) : new Uint8Array(0);
  return tlv(TAG.integer, pad, trimmed);
}

export const small = (value: number) => unsigned(Uint8Array.of(value));

export function oid(dotted: string): Uint8Array {
  const [first = 0, second = 0, ...rest] = dotted.split('.').map(Number);
  const bytes: number[] = [];
  for (const value of [first * 40 + second, ...rest]) {
    const group = [value & 0x7f];
    for (let v = Math.floor(value / 128); v > 0; v = Math.floor(v / 128)) {
      group.unshift((v & 0x7f) | 0x80);
    }
    bytes.push(...group);
  }
  return tlv(TAG.oid, Uint8Array.from(bytes));
}
