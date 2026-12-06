/**
 * A small, strict DER reader: enough to walk the outer structure of
 * certificates, keys and requests and tell them apart. It never allocates
 * more than the input, refuses indefinite lengths (BER, not DER) and limits
 * nesting, so hostile input cannot exhaust memory or the stack.
 */

export const MAX_DEPTH = 32;

export type Node = {
  /** The first identifier byte: class, constructed bit and short tag number together. */
  tag: number;
  constructed: boolean;
  /** Offset of the content within the whole input. */
  start: number;
  /** Offset just past the content. */
  end: number;
  children: Node[];
};

export class DerError extends Error {
  constructor(readonly reason: 'malformed' | 'deep') {
    super(reason);
  }
}

export const TAG = {
  integer: 0x02,
  bitString: 0x03,
  octetString: 0x04,
  null: 0x05,
  oid: 0x06,
  utcTime: 0x17,
  generalizedTime: 0x18,
  sequence: 0x30,
  set: 0x31,
  context0: 0xa0,
  context1: 0xa1,
} as const;

function readNode(data: Uint8Array, offset: number, limit: number, depth: number): Node {
  if (depth > MAX_DEPTH) throw new DerError('deep');
  let at = offset;
  if (at >= limit) throw new DerError('malformed');
  const tag = data[at] ?? 0;
  at += 1;
  if ((tag & 0x1f) === 0x1f) {
    // High tag numbers continue while the top bit is set.
    let guard = 0;
    while (at < limit && ((data[at] ?? 0) & 0x80) !== 0) {
      at += 1;
      guard += 1;
      if (guard > 4) throw new DerError('malformed');
    }
    at += 1;
  }
  if (at >= limit) throw new DerError('malformed');
  const first = data[at] ?? 0;
  at += 1;
  let length = first;
  if (first & 0x80) {
    const count = first & 0x7f;
    if (count === 0 || count > 4) throw new DerError('malformed');
    length = 0;
    for (let index = 0; index < count; index += 1) {
      if (at >= limit) throw new DerError('malformed');
      length = length * 256 + (data[at] ?? 0);
      at += 1;
    }
  }
  const end = at + length;
  if (end > limit) throw new DerError('malformed');
  const constructed = (tag & 0x20) !== 0;
  const children: Node[] = [];
  if (constructed) {
    let child = at;
    while (child < end) {
      const node = readNode(data, child, end, depth + 1);
      children.push(node);
      child = node.end;
    }
  }
  return { tag, constructed, start: at, end, children };
}

/**
 * Reads one DER value from the start of `data`. Returns it with the number of
 * bytes it used, so a caller can tell trailing data apart.
 */
export function readDer(data: Uint8Array): Node {
  return readNode(data, 0, data.length, 0);
}

export function content(data: Uint8Array, node: Node): Uint8Array {
  return data.subarray(node.start, node.end);
}

/** Dotted form of an OBJECT IDENTIFIER's content. */
export function oidOf(data: Uint8Array, node: Node | undefined): string | null {
  if (!node || node.tag !== TAG.oid) return null;
  const bytes = content(data, node);
  if (bytes.length === 0 || bytes.length > 64) return null;
  const parts: number[] = [];
  let value = 0;
  for (const byte of bytes) {
    value = value * 128 + (byte & 0x7f);
    if (!(byte & 0x80)) {
      parts.push(value);
      value = 0;
    }
  }
  const [head = 0, ...rest] = parts;
  const first = head < 40 ? 0 : head < 80 ? 1 : 2;
  return [first, head - first * 40, ...rest].join('.');
}

/** Size in bits of an INTEGER's magnitude, ignoring the sign-padding zero byte. */
export function integerBits(data: Uint8Array, node: Node | undefined): number {
  if (!node || node.tag !== TAG.integer) return 0;
  const bytes = content(data, node);
  let start = 0;
  while (start < bytes.length && bytes[start] === 0) start += 1;
  if (start === bytes.length) return 0;
  return (bytes.length - start - 1) * 8 + (32 - Math.clz32(bytes[start] ?? 0));
}

/** The value of a small INTEGER, or null when it is not one. */
export function smallInteger(data: Uint8Array, node: Node | undefined): number | null {
  if (!node || node.tag !== TAG.integer) return null;
  const bytes = content(data, node);
  if (bytes.length === 0 || bytes.length > 4) return null;
  let value = 0;
  for (const byte of bytes) value = value * 256 + byte;
  return value;
}

/** Parses DER found inside a BIT STRING (skipping its unused-bits byte) or an OCTET STRING. */
export function nested(data: Uint8Array, node: Node | undefined): Uint8Array | null {
  if (!node) return null;
  if (node.tag === TAG.bitString) return data.subarray(node.start + 1, node.end);
  if (node.tag === TAG.octetString) return content(data, node);
  return null;
}
