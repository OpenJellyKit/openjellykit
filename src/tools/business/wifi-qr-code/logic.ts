import { encodeQr, layoutQr, type ErrorCorrection, type QrMatrix } from '@/engines/qr-matrix';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

export type Security = 'WPA' | 'WEP' | 'nopass';

export type Network = {
  ssid: string;
  security: Security;
  password: string;
  hidden: boolean;
};

/** Backslash-escapes the characters the Wi-Fi QR format reserves: \ ; , : and ". */
export function escapeWifi(value: string): string {
  return value.replace(/[\\;,:"]/g, (character) => `\\${character}`);
}

const HEX = /^[0-9a-f]+$/i;
const PRINTABLE_ASCII = /^[\x20-\x7e]*$/;

function utf8Length(text: string): number {
  return new TextEncoder().encode(text).length;
}

function checkPassword(security: Security, password: string): void {
  if (security === 'nopass') return;
  if (password === '') throw new ToolError(s.enterPassword);
  const length = [...password].length;
  if (security === 'WPA') {
    if (length === 64 && HEX.test(password)) return;
    if (!PRINTABLE_ASCII.test(password)) throw new ToolError(s.wpaAscii);
    if (length < 8 || length > 63) throw new ToolError(s.wpaLength(length));
    return;
  }
  const asciiKey = PRINTABLE_ASCII.test(password) && (length === 5 || length === 13);
  const hexKey = HEX.test(password) && (length === 10 || length === 26);
  if (!asciiKey && !hexKey) throw new ToolError(s.wepLength);
}

/**
 * The text a phone camera reads to join a network, in the de facto format
 * (`WIFI:T:WPA;S:name;P:password;;`) that Android and iOS cameras understand.
 * Validates the name and the password against what the security type allows,
 * so a code that could never join is not printed.
 */
export function wifiPayload(network: Network): string {
  const { ssid, security, password, hidden } = network;
  if (ssid === '') throw new ToolError(s.enterNetwork);
  const bytes = utf8Length(ssid);
  if (bytes > 32) throw new ToolError(s.networkTooLong(bytes));
  checkPassword(security, password);
  const parts = [`T:${security}`, `S:${escapeWifi(ssid)}`];
  if (security !== 'nopass') parts.push(`P:${escapeWifi(password)}`);
  if (hidden) parts.push(code`H:true`);
  return `WIFI:${parts.join(';')};;`;
}

export function networkMatrix(network: Network, level: ErrorCorrection): QrMatrix {
  return encodeQr(wifiPayload(network), level);
}

/** The card is 4 × 5.6 in at 250 dpi: large enough to print sharply, small enough for any canvas. */
export const CARD = { width: 1000, height: 1400, padding: 70, codeSide: 720 } as const;

export type CardLayout = {
  cell: number;
  codeX: number;
  codeY: number;
  codeSide: number;
  titleY: number;
  textTop: number;
  textWidth: number;
};

/** Where the parts of the printable card go, for a code with `modules` modules a side. */
export function cardLayout(modules: number): CardLayout {
  const { cell, pixels } = layoutQr(modules, 0, CARD.codeSide);
  const codeX = Math.round((CARD.width - pixels) / 2);
  const codeY = 200;
  return {
    cell,
    codeX,
    codeY,
    codeSide: pixels,
    titleY: 130,
    textTop: codeY + pixels + 90,
    textWidth: CARD.width - CARD.padding * 2,
  };
}

/** Characters as people see them, so a line break never splits an emoji or an accent. */
function graphemes(text: string): string[] {
  if (typeof Intl.Segmenter === 'function') {
    return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map(
      (part) => part.segment,
    );
  }
  return [...text];
}

/**
 * Chooses the largest font size (from `sizes`, largest first) at which `text`
 * fits `maxWidth` on one line; failing that, breaks it at the smallest size
 * into as few lines as fit. `measure` returns the width of a text at a size.
 */
export function fitText(
  text: string,
  maxWidth: number,
  sizes: readonly number[],
  measure: (text: string, size: number) => number,
): { size: number; lines: string[] } {
  for (const size of sizes) {
    if (measure(text, size) <= maxWidth) return { size, lines: [text] };
  }
  const size = sizes[sizes.length - 1] ?? 16;
  const lines: string[] = [];
  let line = '';
  for (const character of graphemes(text)) {
    if (line !== '' && measure(line + character, size) > maxWidth) {
      lines.push(line);
      line = character;
    } else line += character;
  }
  if (line !== '') lines.push(line);
  return { size, lines };
}
