import { toHex } from '@/engines/hex-dump';

/** Bytes as upper-case hex pairs joined by colons: `AB:CD:EF`. */
export function colonHex(bytes: Uint8Array): string {
  return toHex(bytes, ':').toUpperCase();
}

/**
 * SHA-1 and SHA-256 over the exact DER bytes, as colon hex: the fingerprints
 * browsers and `openssl x509 -fingerprint` show for a certificate.
 */
export async function fingerprints(der: Uint8Array): Promise<{ sha1: string; sha256: string }> {
  const data = Uint8Array.from(der);
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const [sha1, sha256] = await Promise.all([
      subtle.digest('SHA-1', data),
      subtle.digest('SHA-256', data),
    ]);
    return { sha1: colonHex(new Uint8Array(sha1)), sha256: colonHex(new Uint8Array(sha256)) };
  }
  const [{ sha1 }, { sha256 }] = await Promise.all([
    import('@noble/hashes/legacy.js'),
    import('@noble/hashes/sha2.js'),
  ]);
  return { sha1: colonHex(sha1(data)), sha256: colonHex(sha256(data)) };
}

/**
 * A DER INTEGER's content bytes (a serial number) as upper-case hex with no
 * separators. The 00 byte DER adds before a high bit, so that the number stays
 * positive, is dropped. `negative` is true when the encoding is a negative
 * number, which RFC 5280 forbids but some certificates carry; the hex is then
 * the raw two's-complement bytes.
 */
export function serialNumberHex(bytes: Uint8Array): { hex: string; negative: boolean } {
  if (bytes.length === 0) return { hex: '00', negative: false };
  const first = bytes[0] ?? 0;
  const negative = first >= 0x80;
  const trimmed = !negative && first === 0 && bytes.length > 1 ? bytes.subarray(1) : bytes;
  return { hex: toHex(trimmed, '').toUpperCase(), negative };
}
