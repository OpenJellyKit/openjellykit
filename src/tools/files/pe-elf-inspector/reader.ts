/**
 * Bounds-checked reads from a file's bytes. Every offset in an executable
 * comes from the file itself, so none is trusted: a read outside the file
 * returns null instead of throwing or reading garbage, and the parsers skip
 * the structure it belonged to.
 */
export class ByteReader {
  readonly bytes: Uint8Array;
  readonly length: number;
  private readonly view: DataView;
  littleEndian: boolean;

  constructor(bytes: Uint8Array, littleEndian = true) {
    this.bytes = bytes;
    this.length = bytes.length;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.littleEndian = littleEndian;
  }

  has(offset: number, size: number): boolean {
    return Number.isSafeInteger(offset) && offset >= 0 && size >= 0 && offset + size <= this.length;
  }

  u8(offset: number): number | null {
    return this.has(offset, 1) ? this.view.getUint8(offset) : null;
  }

  u16(offset: number): number | null {
    return this.has(offset, 2) ? this.view.getUint16(offset, this.littleEndian) : null;
  }

  u32(offset: number): number | null {
    return this.has(offset, 4) ? this.view.getUint32(offset, this.littleEndian) : null;
  }

  i32(offset: number): number | null {
    return this.has(offset, 4) ? this.view.getInt32(offset, this.littleEndian) : null;
  }

  u64(offset: number): bigint | null {
    return this.has(offset, 8) ? this.view.getBigUint64(offset, this.littleEndian) : null;
  }

  /** A NUL-terminated string of at most `max` bytes, decoded as UTF-8. */
  cString(offset: number, max = 4096): string | null {
    if (!this.has(offset, 1)) return null;
    const end = Math.min(this.length, offset + max);
    let stop = offset;
    while (stop < end && this.bytes[stop] !== 0) stop++;
    return UTF8.decode(this.bytes.subarray(offset, stop));
  }

  /** A fixed-width field padded with NULs (PE section names). */
  fixedString(offset: number, size: number): string | null {
    if (!this.has(offset, size)) return null;
    const field = this.bytes.subarray(offset, offset + size);
    const stop = field.indexOf(0);
    return UTF8.decode(stop === -1 ? field : field.subarray(0, stop));
  }
}

const UTF8 = new TextDecoder('utf-8', { fatal: false });

/** A 64-bit value as a number when it fits exactly, else null. */
export function toSafe(value: bigint | null): number | null {
  if (value === null || value > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(value);
}

export function hex(value: number | bigint, digits = 0): string {
  return `0x${value.toString(16).padStart(digits, '0')}`;
}
