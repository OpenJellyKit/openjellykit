/*
 * The two checksums the formats carry: CRC-32 in a gzip trailer and Adler-32 in a
 * zlib one. The decompression library does not check either, so the tool does,
 * to tell a damaged file from a good one.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** Running CRC-32 (the gzip and zip polynomial). Start from 0, feed chunks, read `value`. */
export class Crc32 {
  private c = 0xffffffff;

  update(bytes: Uint8Array): void {
    let c = this.c;
    for (let i = 0; i < bytes.length; i++) {
      c = (CRC_TABLE[(c ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
    }
    this.c = c;
  }

  get value(): number {
    return (this.c ^ 0xffffffff) >>> 0;
  }
}

/** Running Adler-32, as in a zlib trailer. */
export class Adler32 {
  private a = 1;
  private b = 0;

  update(bytes: Uint8Array): void {
    let { a, b } = this;
    // 5552 is the most bytes that can be summed before the 32-bit sums must be reduced.
    for (let start = 0; start < bytes.length; start += 5552) {
      const end = Math.min(start + 5552, bytes.length);
      for (let i = start; i < end; i++) {
        a += bytes[i] ?? 0;
        b += a;
      }
      a %= 65521;
      b %= 65521;
    }
    this.a = a;
    this.b = b;
  }

  get value(): number {
    return ((this.b << 16) | this.a) >>> 0;
  }
}
