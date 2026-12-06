/**
 * Bytes laid out the way hex editors show them: an offset column, the bytes in
 * hexadecimal and the same bytes as printable ASCII. Shared by the file
 * inspector's header preview and the hex viewer.
 */

export type DumpRow = {
  /** Offset of the row's first byte in the whole file. */
  offset: number;
  /** The row's bytes as two-digit hex, space separated, with a wider gap after the eighth. */
  hex: string;
  /** The row's bytes as ASCII, with a dot for anything that is not printable. */
  ascii: string;
};

export type DumpOptions = {
  /** Offset of `bytes[0]` in the whole file. Default 0. */
  offset?: number;
  /** Bytes per row, 1 to 64. Default 16. */
  width?: number;
  /** Minimum digits in the offset column. Default 8. */
  offsetDigits?: number;
};

/** Lowercase two-digit hex for one byte. */
export function byteHex(byte: number): string {
  return (byte & 0xff).toString(16).padStart(2, '0');
}

/** Bytes as hex pairs joined by `separator` ("89 50 4e 47"). */
export function toHex(bytes: Uint8Array, separator = ' '): string {
  const parts: string[] = new Array<string>(bytes.length);
  for (let i = 0; i < bytes.length; i++) parts[i] = byteHex(bytes[i] ?? 0);
  return parts.join(separator);
}

/** The byte as a printable ASCII character, or "." for control and non-ASCII bytes. */
export function printable(byte: number): string {
  return byte >= 0x20 && byte <= 0x7e ? String.fromCharCode(byte) : '.';
}

/** An offset as uppercase hex, zero-padded to `digits`. Larger offsets keep every digit. */
export function formatOffset(offset: number, digits = 8): string {
  return Math.max(0, Math.floor(offset)).toString(16).toUpperCase().padStart(digits, '0');
}

function clampWidth(width: number | undefined): number {
  const w = Math.floor(width ?? 16);
  return Number.isFinite(w) ? Math.min(64, Math.max(1, w)) : 16;
}

/** Splits bytes into rows of `width`. The last row may be shorter. */
export function dumpRows(bytes: Uint8Array, options: DumpOptions = {}): DumpRow[] {
  const width = clampWidth(options.width);
  const base = options.offset ?? 0;
  const rows: DumpRow[] = [];
  for (let start = 0; start < bytes.length; start += width) {
    const slice = bytes.subarray(start, Math.min(bytes.length, start + width));
    const hexParts: string[] = [];
    let ascii = '';
    for (let i = 0; i < slice.length; i++) {
      const byte = slice[i] ?? 0;
      hexParts.push((i === 8 && width > 8 ? ' ' : '') + byteHex(byte));
      ascii += printable(byte);
    }
    rows.push({ offset: base + start, hex: hexParts.join(' '), ascii });
  }
  return rows;
}

/**
 * The classic three-column dump as one block of text. Short last rows are
 * padded so the ASCII column stays aligned.
 */
export function formatDump(bytes: Uint8Array, options: DumpOptions = {}): string {
  const width = clampWidth(options.width);
  const digits = options.offsetDigits ?? 8;
  const fullHexWidth = width * 3 - 1 + (width > 8 ? 1 : 0);
  return dumpRows(bytes, options)
    .map(
      (row) =>
        `${formatOffset(row.offset, digits)}  ${row.hex.padEnd(fullHexWidth, ' ')}  |${row.ascii}|`,
    )
    .join('\n');
}
