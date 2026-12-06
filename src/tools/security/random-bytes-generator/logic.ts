import { base64ToBytes, bytesToBase64 } from '@/engines/base64';
import { bytesToHex, hexToBytes, randomBytes } from '@/engines/secure-random';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { MAX_BYTES, MIN_BYTES } from './limits';
import type { Options } from './options';
import { s } from './strings';

export type Encoding = Options['encoding'];

export function encodeBytes(bytes: Uint8Array, encoding: Encoding): string {
  if (encoding === 'hex') return bytesToHex(bytes);
  return bytesToBase64(bytes, encoding === 'base64url');
}

export function decodeValue(value: string, encoding: Encoding): Uint8Array {
  return encoding === 'hex' ? hexToBytes(value) : base64ToBytes(value);
}

/** Fresh random bytes of the chosen size, in the chosen encoding. */
export function generateBytes(
  options: Options,
  source: (count: number) => Uint8Array = randomBytes,
): string {
  const { bytes, encoding } = options;
  if (!Number.isInteger(bytes) || bytes < MIN_BYTES || bytes > MAX_BYTES) {
    throw new ToolError(s.chooseSize(MIN_BYTES, MAX_BYTES));
  }
  return encodeBytes(source(bytes), encoding);
}

/**
 * The value shown, re-expressed in every encoding, so any of them can be
 * copied. Null when the value is not in `encoding`, which happens for a moment
 * after the encoding changes and before the shell has generated a new value.
 */
export function allEncodings(value: string, encoding: Encoding): Readout | null {
  let bytes: Uint8Array;
  try {
    bytes = decodeValue(value, encoding);
  } catch {
    return null;
  }
  const row = (label: string, text: string) => ({ label, value: text, mono: true, copy: true });
  return {
    sections: [
      { kind: 'note', tone: 'neutral', text: s.sizeSummary(bytes.length, bytes.length * 8) },
      {
        kind: 'rows',
        title: s.sameBytes,
        rows: [
          row(s.hex, encodeBytes(bytes, 'hex')),
          row(s.base64, encodeBytes(bytes, 'base64')),
          row(s.base64url, encodeBytes(bytes, 'base64url')),
        ],
      },
    ],
  };
}
