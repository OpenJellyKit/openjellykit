import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Inputs, Operation } from './options';
import { s } from './strings';

const SEPARATORS = /[\s_]/g;
const PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^0x([0-9a-f]+)$/i, '0x'],
  [/^0b([01]+)$/i, '0b'],
  [/^0o([0-7]+)$/i, '0o'],
  [/^([0-9]+)$/, ''],
];

/** Reads a whole number in decimal, 0x hex, 0b binary or 0o octal, with an optional sign. */
export function parseWhole(text: string, name: string): bigint {
  const trimmed = text.trim();
  if (!trimmed) throw new ToolError(s.enterValue(name));
  let body = trimmed.replace(/^[−-]/, '-').replace(/^\+/, '');
  const negative = body.startsWith('-');
  if (negative) body = body.slice(1);
  // Separators only between digits: "0x_FF" and "1__" are typos, not numbers.
  if (/^[\s_]|[\s_]$|[\s_]{2}/.test(body)) {
    throw new ToolError(s.notAnInteger(name, trimmed), { detail: s.notAnIntegerDetail });
  }
  const compact = body.replace(SEPARATORS, '');
  for (const [pattern, prefix] of PATTERNS) {
    const match = pattern.exec(compact);
    if (match) {
      const magnitude = BigInt(`${prefix}${match[1] ?? ''}`);
      return negative ? -magnitude : magnitude;
    }
  }
  throw new ToolError(s.notAnInteger(name, trimmed), { detail: s.notAnIntegerDetail });
}

/** A value as `width` bits: negatives in two's complement; refuses what does not fit. */
export function toBits(value: bigint, width: number, name: string): bigint {
  const low = -(1n << BigInt(width - 1));
  const high = (1n << BigInt(width)) - 1n;
  if (value < low || value > high) {
    throw new ToolError(s.outOfRange(name, width, low.toString(), high.toString()), {
      detail: s.outOfRangeDetail,
    });
  }
  return BigInt.asUintN(width, value);
}

/** Applies an operation to unsigned `width`-bit values; `b` is the place count for shifts. */
export function apply(operation: Operation, a: bigint, b: bigint, width: number): bigint {
  const w = BigInt(width);
  const mask = (1n << w) - 1n;
  switch (operation) {
    case 'and':
      return a & b;
    case 'or':
      return a | b;
    case 'xor':
      return a ^ b;
    case 'nand':
      return ~(a & b) & mask;
    case 'nor':
      return ~(a | b) & mask;
    case 'xnor':
      return ~(a ^ b) & mask;
    case 'not':
      return ~a & mask;
    case 'shl':
      return (a << b) & mask;
    case 'shr':
      return a >> b;
    case 'sar':
      return BigInt.asUintN(width, BigInt.asIntN(width, a) >> b);
    case 'rol': {
      const k = b % w;
      return ((a << k) | (a >> (w - k))) & mask;
    }
    case 'ror': {
      const k = b % w;
      return ((a >> k) | (a << (w - k))) & mask;
    }
  }
}

/** 0b0000 1010 style: every bit, in groups of four. */
export function binary(value: bigint, width: number): string {
  const digits = value.toString(2).padStart(width, '0');
  return digits.replace(/(.{4})(?=.)/g, '$1 ');
}

export function hex(value: bigint, width: number): string {
  return code`0x${value
    .toString(16)
    .toUpperCase()
    .padStart(width / 4, '0')}`;
}

function popcount(value: bigint): number {
  let count = 0;
  for (const bit of value.toString(2)) if (bit === '1') count += 1;
  return count;
}

const SYMBOL: Record<Operation, string> = {
  and: 'AND',
  or: 'OR',
  xor: 'XOR',
  nand: 'NAND',
  nor: 'NOR',
  xnor: 'XNOR',
  not: 'NOT',
  shl: '<<',
  sar: '>>',
  shr: '>>>',
  rol: 'ROL',
  ror: 'ROR',
};

const SHIFTS = new Set<Operation>(['shl', 'sar', 'shr', 'rol', 'ror']);

/** Room for the longest row label in the working, "ROR 128". */
const LABEL_WIDTH = 7;

export function calculate(inputs: Inputs): Readout {
  const width = Number(inputs.width);
  const operation = inputs.operation;
  const symbol = SYMBOL[operation];
  const a = toBits(parseWhole(inputs.a, s.a), width, s.a);
  let b = 0n;
  let expression: string;
  let working: string;
  if (operation === 'not') {
    expression = code`NOT ${hex(a, width)}`;
    working = '';
  } else if (SHIFTS.has(operation)) {
    b = parseWhole(inputs.places, s.places);
    if (b < 0n || b > BigInt(width)) throw new ToolError(s.badShift(width));
    expression = code`${hex(a, width)} ${symbol} ${b.toString()}`;
    working = '';
  } else {
    b = toBits(parseWhole(inputs.b, s.b), width, s.b);
    expression = code`${hex(a, width)} ${symbol} ${hex(b, width)}`;
    working = code`${'b'.padStart(LABEL_WIDTH)}  ${binary(b, width)}\n`;
  }
  const result = apply(operation, a, b, width);
  const label = SHIFTS.has(operation) ? code`${symbol} ${b.toString()}` : symbol;
  const lines =
    code`${'a'.padStart(LABEL_WIDTH)}  ${binary(a, width)}\n` +
    working +
    code`${label.padStart(LABEL_WIDTH)}  ${binary(result, width)}`;
  const signed = BigInt.asIntN(width, result);
  return {
    summary: { tone: 'ok', text: s.summary(expression, hex(result, width)) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.hex, value: hex(result, width) },
          { label: s.unsigned, value: result.toString() },
          { label: s.signed, value: signed.toString(), hint: s.signedHint },
        ],
      },
      { kind: 'code', title: s.working, text: lines },
      {
        kind: 'rows',
        title: s.allForms,
        rows: [
          {
            label: s.binary,
            value: code`0b${result.toString(2).padStart(width, '0')}`,
            mono: true,
            copy: true,
          },
          { label: s.hex, value: hex(result, width), mono: true, copy: true },
          { label: s.octal, value: code`0o${result.toString(8)}`, mono: true, copy: true },
          { label: s.unsigned, value: result.toString(), mono: true, copy: true },
          { label: s.signed, value: signed.toString(), mono: true, copy: true },
          { label: s.bitsSet, value: s.bitsSetValue(popcount(result), width) },
        ],
      },
    ],
  };
}
