import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { s } from './strings';

export const MAX_DIGITS = 32;
export const MAX_LINES = 1000;

/** True when the digit string passes the Luhn (mod 10) check. */
export function luhnValid(digits: string): boolean {
  return digits.length > 0 && luhnSum(digits, false) % 10 === 0;
}

/**
 * The Luhn sum. With `forCheckDigit`, `digits` is the number without its last
 * digit, so the doubling starts from the rightmost digit given.
 */
function luhnSum(digits: string, forCheckDigit: boolean): number {
  let sum = 0;
  let double = forCheckDigit;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum;
}

/** The check digit that makes `payload` followed by it pass the Luhn check. */
export function luhnCheckDigit(payload: string): string {
  return String((10 - (luhnSum(payload, true) % 10)) % 10);
}

type Network = {
  name: string;
  /** Inclusive prefix ranges; both ends have the same number of digits. */
  ranges: [string, string][];
  lengths: number[];
};

const span = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, i) => min + i);

const NETWORKS: Network[] = [
  { name: s.visa, ranges: [['4', '4']], lengths: [13, 16, 19] },
  {
    name: s.mastercard,
    ranges: [
      ['51', '55'],
      ['2221', '2720'],
    ],
    lengths: [16],
  },
  {
    name: s.amex,
    ranges: [
      ['34', '34'],
      ['37', '37'],
    ],
    lengths: [15],
  },
  {
    name: s.discover,
    ranges: [
      ['6011', '6011'],
      ['644', '649'],
      ['65', '65'],
    ],
    lengths: span(16, 19),
  },
  { name: s.jcb, ranges: [['3528', '3589']], lengths: span(16, 19) },
  {
    name: s.diners,
    ranges: [
      ['300', '305'],
      ['3095', '3095'],
      ['36', '36'],
      ['38', '39'],
    ],
    lengths: span(14, 19),
  },
  { name: s.unionpay, ranges: [['62', '62']], lengths: span(16, 19) },
  {
    name: s.maestro,
    ranges: [
      ['5018', '5018'],
      ['5020', '5020'],
      ['5038', '5038'],
      ['5893', '5893'],
      ['6304', '6304'],
      ['6759', '6759'],
      ['6761', '6763'],
    ],
    lengths: span(12, 19),
  },
  { name: s.mir, ranges: [['2200', '2204']], lengths: span(16, 19) },
  {
    name: s.rupay,
    ranges: [
      ['508', '508'],
      ['60', '60'],
      ['6521', '6522'],
      ['81', '82'],
    ],
    lengths: [16],
  },
  { name: s.troy, ranges: [['9792', '9792']], lengths: [16] },
  {
    name: s.verve,
    ranges: [
      ['506099', '506198'],
      ['650002', '650027'],
    ],
    lengths: [16, 18, 19],
  },
  { name: s.uatp, ranges: [['1', '1']], lengths: [15] },
  { name: s.dankort, ranges: [['5019', '5019']], lengths: [16] },
];

export type NetworkMatch = { name: string; lengths: number[]; lengthOk: boolean };

/** The network whose most specific prefix range contains the number, if any. */
export function detectNetwork(digits: string): NetworkMatch | null {
  let best: { network: Network; specificity: number } | null = null;
  for (const network of NETWORKS) {
    for (const [low, high] of network.ranges) {
      if (digits.length < low.length) continue;
      const prefix = digits.slice(0, low.length);
      // Same-length digit strings compare correctly as text.
      if (prefix >= low && prefix <= high && (!best || low.length > best.specificity)) {
        best = { network, specificity: low.length };
      }
    }
  }
  if (!best) return null;
  return {
    name: best.network.name,
    lengths: best.network.lengths,
    lengthOk: best.network.lengths.includes(digits.length),
  };
}

/** Groups the digits the way the card network prints them. */
export function groupDigits(digits: string): string {
  const pattern =
    digits.length === 15 && /^3[47]/.test(digits)
      ? [4, 6, 5]
      : digits.length === 14 && /^3/.test(digits)
        ? [4, 6, 4]
        : null;
  if (pattern) {
    const parts: string[] = [];
    let at = 0;
    for (const size of pattern) {
      parts.push(digits.slice(at, at + size));
      at += size;
    }
    return parts.join(' ');
  }
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export type CardCheck = {
  digits: string;
  valid: boolean;
  checkDigit: string;
  expectedCheckDigit: string;
  network: NetworkMatch | null;
  cardLength: boolean;
};

export function checkCard(digits: string): CardCheck {
  const payload = digits.slice(0, -1);
  const checkDigit = digits.slice(-1);
  return {
    digits,
    valid: luhnValid(digits),
    checkDigit,
    expectedCheckDigit: digits.length > 1 ? luhnCheckDigit(payload) : '0',
    network: detectNetwork(digits),
    cardLength: digits.length >= 12 && digits.length <= 19,
  };
}

/** Splits the input into digit strings, one per non-empty line. */
export function parseNumbers(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const numbers: string[] = [];
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed === '') return;
    if (!/^[\d\s.-]+$/.test(trimmed)) throw new ToolError(s.notDigits(index + 1));
    const digits = trimmed.replace(/[\s.-]/g, '');
    if (digits === '') throw new ToolError(s.notDigits(index + 1));
    if (digits.length > MAX_DIGITS) throw new ToolError(s.tooLong(index + 1, MAX_DIGITS));
    numbers.push(digits);
  });
  if (numbers.length === 0) throw new ToolError(s.empty);
  if (numbers.length > MAX_LINES) throw new ToolError(s.tooManyLines(MAX_LINES));
  return numbers;
}

function describeLengths(lengths: number[]): string {
  const min = Math.min(...lengths);
  const max = Math.max(...lengths);
  if (lengths.length > 2 && max - min + 1 === lengths.length) return s.lengthRange(min, max);
  const list = lengths.map(String);
  const last = list.pop() ?? '';
  return s.lengthList(list.length > 0 ? `${list.join(s.listJoin)}${s.or}${last}` : last);
}

const MII = [s.mii0, s.mii1, s.mii2, s.mii3, s.mii4, s.mii5, s.mii6, s.mii7, s.mii8, s.mii9];

function detail(check: CardCheck): Readout {
  const { network } = check;
  const rows: ReadoutRow[] = [
    { label: s.number, value: groupDigits(check.digits), mono: true, copy: true },
    { label: s.digits, value: s.digitCount(check.digits.length) },
    { label: s.luhn, value: check.valid ? s.pass : s.fail, tone: check.valid ? 'ok' : 'danger' },
    {
      label: s.checkDigit,
      value: check.valid
        ? s.checkDigitOk(check.checkDigit)
        : s.checkDigitWrong(check.checkDigit, check.expectedCheckDigit),
      mono: true,
    },
    { label: s.network, value: network?.name ?? s.unknownNetwork },
  ];
  if (network) {
    rows.push({
      label: s.lengthLabel,
      value: network.lengthOk ? s.lengthOk : s.lengthWrong(describeLengths(network.lengths)),
      tone: network.lengthOk ? 'ok' : 'warn',
    });
  }
  rows.push({ label: s.industry, value: MII[Number(check.digits[0])] ?? '' });

  const sections: ReadoutSection[] = [{ kind: 'rows', title: s.details, rows }];
  if (!check.cardLength) sections.push({ kind: 'note', tone: 'warn', text: s.lengthNote });
  sections.push({
    kind: 'note',
    tone: check.valid ? 'info' : 'warn',
    text: check.valid ? s.passNote : s.failNote,
  });
  sections.push({ kind: 'note', tone: 'neutral', text: s.privacyNote });

  const summary = check.valid
    ? {
        tone: 'ok' as const,
        text: network ? s.validSummary(network.name) : s.validNoNetwork,
      }
    : { tone: 'danger' as const, text: s.invalidSummary };
  return { summary, sections };
}

export function inspect(text: string): Readout {
  const checks = parseNumbers(text).map(checkCard);
  const [only] = checks;
  if (only && checks.length === 1) return detail(only);

  const valid = checks.filter((c) => c.valid).length;
  return {
    summary: {
      tone: valid === checks.length ? 'ok' : 'warn',
      text: s.manySummary(valid, checks.length),
    },
    sections: [
      {
        kind: 'table',
        title: s.table,
        columns: [s.colLine, s.colNumber, s.colLuhn, s.colNetwork, s.colLength],
        numeric: [0],
        rows: checks.map((check, index) => [
          String(index + 1),
          groupDigits(check.digits),
          check.valid ? s.pass : s.fail,
          check.network?.name ?? s.unknownNetwork,
          check.network && !check.network.lengthOk
            ? s.lengthWrong(describeLengths(check.network.lengths))
            : s.digitCount(check.digits.length),
        ]),
      },
      { kind: 'note', tone: 'info', text: s.passNote },
      { kind: 'note', tone: 'neutral', text: s.privacyNote },
    ],
  };
}
