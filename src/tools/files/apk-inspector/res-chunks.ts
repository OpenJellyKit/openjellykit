/**
 * The chunk format shared by Android's compiled XML and its resource table
 * (frameworks/base ResourceTypes.h): every chunk starts with a type, a header
 * size and a total size, little-endian. All reads are bounds-checked: a value
 * outside the buffer reads as 0 or an empty string, never past the end.
 */
export const RES_STRING_POOL = 0x0001;
export const RES_TABLE = 0x0002;
export const RES_XML = 0x0003;
export const RES_XML_START_NAMESPACE = 0x0100;
export const RES_XML_END_NAMESPACE = 0x0101;
export const RES_XML_START_ELEMENT = 0x0102;
export const RES_XML_END_ELEMENT = 0x0103;
export const RES_XML_RESOURCE_MAP = 0x0180;
export const RES_TABLE_PACKAGE = 0x0200;
export const RES_TABLE_TYPE = 0x0201;

export const TYPE_NULL = 0x00;
export const TYPE_REFERENCE = 0x01;
export const TYPE_ATTRIBUTE = 0x02;
export const TYPE_STRING = 0x03;
export const TYPE_FLOAT = 0x04;
export const TYPE_DIMENSION = 0x05;
export const TYPE_FRACTION = 0x06;
export const TYPE_INT_DEC = 0x10;
export const TYPE_INT_HEX = 0x11;
export const TYPE_INT_BOOLEAN = 0x12;
export const TYPE_COLOR_FIRST = 0x1c;
export const TYPE_COLOR_LAST = 0x1f;

/** Most strings a pool may declare: a lying count cannot make the reader allocate wildly. */
const MAX_STRINGS = 1_000_000;

export class Chunks {
  private readonly view: DataView;
  constructor(readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get length(): number {
    return this.bytes.length;
  }

  has(offset: number, size: number): boolean {
    return offset >= 0 && size >= 0 && offset + size <= this.bytes.length;
  }

  u8(offset: number): number {
    return this.has(offset, 1) ? this.view.getUint8(offset) : 0;
  }

  u16(offset: number): number {
    return this.has(offset, 2) ? this.view.getUint16(offset, true) : 0;
  }

  u32(offset: number): number {
    return this.has(offset, 4) ? this.view.getUint32(offset, true) : 0;
  }

  i32(offset: number): number {
    return this.has(offset, 4) ? this.view.getInt32(offset, true) : 0;
  }

  f32(offset: number): number {
    return this.has(offset, 4) ? this.view.getFloat32(offset, true) : 0;
  }

  header(offset: number): { type: number; headerSize: number; size: number } {
    return { type: this.u16(offset), headerSize: this.u16(offset + 2), size: this.u32(offset + 4) };
  }
}

const UTF8 = new TextDecoder('utf-8', { fatal: false });
const UTF16 = new TextDecoder('utf-16le', { fatal: false });

/** A string pool chunk, decoded lazily: only the strings asked for are read. */
export class StringPool {
  private readonly cache = new Map<number, string>();
  readonly count: number;
  private readonly utf8: boolean;
  private readonly offsets: number;
  private readonly data: number;

  constructor(
    private readonly c: Chunks,
    private readonly at: number,
  ) {
    const { headerSize } = c.header(at);
    this.count = Math.min(c.u32(at + 8), MAX_STRINGS);
    this.utf8 = (c.u32(at + 16) & 0x100) !== 0;
    this.offsets = at + headerSize;
    this.data = at + c.u32(at + 20);
  }

  get(index: number): string {
    if (index < 0 || index >= this.count) return '';
    const cached = this.cache.get(index);
    if (cached !== undefined) return cached;
    const value = this.read(this.data + this.c.u32(this.offsets + index * 4));
    this.cache.set(index, value);
    return value;
  }

  private read(at: number): string {
    const c = this.c;
    if (this.utf8) {
      // Two lengths, each one or two bytes: characters, then bytes.
      let p = at;
      p += c.u8(p) & 0x80 ? 2 : 1;
      let length = c.u8(p);
      if (length & 0x80) {
        length = ((length & 0x7f) << 8) | c.u8(p + 1);
        p += 2;
      } else {
        p += 1;
      }
      if (!c.has(p, length)) return '';
      return UTF8.decode(c.bytes.subarray(p, p + length));
    }
    let length = c.u16(at);
    let p = at + 2;
    if (length & 0x8000) {
      length = ((length & 0x7fff) << 16) | c.u16(at + 2);
      p += 2;
    }
    if (!c.has(p, length * 2)) return '';
    return UTF16.decode(c.bytes.subarray(p, p + length * 2));
  }
}

/** A typed value (Res_value) as text, in the notation of Android's own tools. */
export function formatValue(
  dataType: number,
  data: number,
  strings: StringPool | null,
  raw: string | null,
): string {
  if (dataType === TYPE_STRING) return raw ?? strings?.get(data) ?? '';
  if (dataType === TYPE_INT_DEC) return String(data | 0);
  if (dataType === TYPE_INT_HEX) return `0x${(data >>> 0).toString(16)}`;
  if (dataType === TYPE_INT_BOOLEAN) return data !== 0 ? 'true' : 'false';
  if (dataType === TYPE_REFERENCE) return `@0x${(data >>> 0).toString(16).padStart(8, '0')}`;
  if (dataType === TYPE_ATTRIBUTE) return `?0x${(data >>> 0).toString(16).padStart(8, '0')}`;
  if (dataType === TYPE_FLOAT) {
    const view = new DataView(new ArrayBuffer(4));
    view.setUint32(0, data >>> 0);
    return String(Math.round(view.getFloat32(0) * 1e6) / 1e6);
  }
  if (dataType === TYPE_DIMENSION || dataType === TYPE_FRACTION)
    return complexToString(dataType, data);
  if (dataType >= TYPE_COLOR_FIRST && dataType <= TYPE_COLOR_LAST)
    return `#${(data >>> 0).toString(16).padStart(8, '0')}`;
  if (dataType === TYPE_NULL) return '';
  return raw ?? `0x${(data >>> 0).toString(16)}`;
}

const RADIX_MULTS = [1 / (1 << 0), 1 / (1 << 7), 1 / (1 << 15), 1 / (1 << 23)];
const DIMENSION_UNITS = ['px', 'dp', 'sp', 'pt', 'in', 'mm'];
const FRACTION_UNITS = ['%', '%p'];

function complexToString(dataType: number, data: number): string {
  const mantissa = data >> 8;
  const radix = (data >> 4) & 0x3;
  const value = Math.round(mantissa * (RADIX_MULTS[radix] ?? 1) * 1e4) / 1e4;
  const unit = data & 0xf;
  if (dataType === TYPE_DIMENSION) return `${value}${DIMENSION_UNITS[unit] ?? ''}`;
  return `${Math.round(value * 100 * 1e4) / 1e4}${FRACTION_UNITS[unit] ?? ''}`;
}
