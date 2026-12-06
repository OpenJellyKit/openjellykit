import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow } from '@/lib/readout';
import { MAX_DIGITS } from './limits';
import type { Inputs } from './options';
import { s } from './strings';

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
const PREFIXES: Record<number, string> = { 2: '0b', 8: '0o', 16: '0x' };

function checkBase(base: number): void {
  if (!Number.isInteger(base) || base < 2 || base > 36) throw new ToolError(s.badBase);
}

/**
 * Reads a whole number written in `base`. A leading minus sign is allowed, as
 * is the usual prefix for bases 2, 8 and 16 (0b, 0o, 0x). Spaces and
 * underscores between digits are ignored.
 */
export function parseInBase(text: string, base: number): bigint {
  checkBase(base);
  let body = text.replace(/[\s_]/g, '');
  const negative = body.startsWith('-') || body.startsWith('−');
  if (negative || body.startsWith('+')) body = body.slice(1);
  const prefix = PREFIXES[base];
  if (prefix && body.toLowerCase().startsWith(prefix)) body = body.slice(2);
  if (body === '') throw new ToolError(s.enterANumber);
  if (body.length > MAX_DIGITS) throw new ToolError(s.tooLong(formatNumber(MAX_DIGITS)));

  for (const character of body) {
    // Lower-case ASCII only: some other letters, such as the Kelvin sign, lower-case to a digit.
    const lower = /[A-Z]/.test(character) ? character.toLowerCase() : character;
    const value = DIGITS.indexOf(lower);
    if (value < 0 || value >= base) {
      throw new ToolError(s.notADigit(character, base), {
        detail: s.digitsAllowed(base, DIGITS[base - 1] ?? ''),
      });
    }
  }

  let result: bigint;
  if (base === 10) result = BigInt(body);
  else if (prefix) result = BigInt(prefix + body);
  else {
    // Horner's rule in chunks small enough for exact float arithmetic, so a
    // long number costs a few thousand BigInt steps rather than one per digit.
    const chunk = Math.floor(53 / Math.log2(base));
    result = 0n;
    for (let start = 0; start < body.length; start += chunk) {
      const piece = body.slice(start, start + chunk);
      result = result * BigInt(base) ** BigInt(piece.length) + BigInt(parseInt(piece, base));
    }
  }
  return negative ? -result : result;
}

export function formatInBase(value: bigint, base: number, uppercase = false): string {
  checkBase(base);
  const text = value.toString(base);
  return uppercase ? text.toUpperCase() : text;
}

const NAMED: [number, string][] = [
  [2, s.binary],
  [8, s.octal],
  [10, s.decimal],
  [16, s.hexadecimal],
];

export function calculate(inputs: Inputs): Readout {
  const fromBase = inputs.from === 'other' ? inputs.fromBase : Number(inputs.from);
  const value = parseInBase(inputs.number, fromBase);
  checkBase(inputs.alsoShow);
  const row = (label: string, base: number): ReadoutRow => ({
    label,
    value: formatInBase(value, base, inputs.uppercase),
    mono: true,
    copy: true,
  });
  const rows = NAMED.map(([base, label]) => row(label, base));
  if (!NAMED.some(([base]) => base === inputs.alsoShow)) {
    rows.push(row(s.baseN(inputs.alsoShow), inputs.alsoShow));
  }
  const magnitude = value < 0n ? -value : value;
  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: s.bitLength,
            value: formatNumber(magnitude === 0n ? 0 : magnitude.toString(2).length),
          },
          { label: s.digitCount, value: formatNumber(magnitude.toString().length) },
        ],
      },
      { kind: 'rows', title: s.inEveryBase, rows },
    ],
  };
}
