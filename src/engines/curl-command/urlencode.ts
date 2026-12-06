const UNRESERVED = /[A-Za-z0-9\-._~]/;
const encoder = new TextEncoder();

/**
 * Percent-encodes the way curl's --data-urlencode does: every UTF-8 byte that
 * is not an RFC 3986 unreserved character, with a space as %20 rather than +.
 * encodeURIComponent would leave ! ' ( ) * as they are.
 */
export function curlUrlEncode(text: string): string {
  let out = '';
  for (const byte of encoder.encode(text)) {
    const char = String.fromCharCode(byte);
    out +=
      byte < 0x80 && UNRESERVED.test(char)
        ? char
        : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return out;
}
