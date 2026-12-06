/**
 * FlateDecode with a ceiling. PDF streams are zlib data, but many writers
 * leave out or damage the checksum, so the deflate data is read raw (the
 * checksum is never needed). Input is fed in slices so that a stream which
 * expands past `cap` is abandoned early instead of being inflated in full.
 */
import type * as FflateModule from 'fflate';

type Fflate = typeof FflateModule;

const SLICE = 64 * 1024;

function zlibHeaderBytes(data: Uint8Array): number | null {
  if (data.length < 2) return 0;
  const cmf = data[0] ?? 0;
  const flg = data[1] ?? 0;
  if ((cmf & 0x0f) !== 8 || cmf >> 4 > 7 || (cmf * 256 + flg) % 31 !== 0) return 0;
  // RFC 1950 FDICT (bit 5 of FLG): preset dictionary streams cannot be decoded raw.
  if ((flg & 0x20) !== 0) return null;
  return 2;
}

/** The inflated bytes, or null when the data is not deflate or would exceed `cap`. */
export function inflateCapped(fflate: Fflate, data: Uint8Array, cap: number): Uint8Array | null {
  if (!(cap >= 0)) return null;
  const start = zlibHeaderBytes(data);
  if (start === null || start >= data.length) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  let over = false;
  const inflater = new fflate.Inflate((chunk) => {
    total += chunk.length;
    if (total > cap) over = true;
    else chunks.push(chunk);
  });
  try {
    for (let at = start; at < data.length && !over; at += SLICE) {
      const end = Math.min(data.length, at + SLICE);
      inflater.push(data.subarray(at, end), end >= data.length);
    }
  } catch {
    return null;
  }
  if (over) return null;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}
