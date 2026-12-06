import { readNumber } from '@/engines/decimal-numbers';
import { formatReal, tidy } from '@/engines/number-display';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Inputs } from './options';
import { s } from './strings';

export type Quantity = 'voltage' | 'current' | 'resistance' | 'power';

export type Values = Record<Quantity, number>;

export const QUANTITIES: readonly Quantity[] = ['voltage', 'current', 'resistance', 'power'];

const SYMBOL: Record<Quantity, string> = {
  voltage: 'V',
  current: 'A',
  resistance: 'Ω',
  power: 'W',
};

const NAME: Record<Quantity, string> = {
  voltage: s.voltageName,
  current: s.currentName,
  resistance: s.resistanceName,
  power: s.powerName,
};

/** Unit words a person may type after a value, longest first so "volts" is not read as "s". */
const UNIT_WORDS: Record<Quantity, readonly string[]> = {
  voltage: ['volts', 'volt', 'v'],
  current: ['amperes', 'ampere', 'amps', 'amp', 'a'],
  resistance: ['ohms', 'ohm', 'ω', 'Ω'],
  power: ['watts', 'watt', 'w'],
};

const PREFIX_POWER: Record<string, number> = {
  p: -12,
  n: -9,
  u: -6,
  µ: -6,
  μ: -6,
  m: -3,
  k: 3,
  K: 3,
  M: 6,
  G: 9,
  T: 12,
};

const PREFIX_PATTERN = /^(.+?)\s*([pnuµμmkKMGT]?)$/;

/**
 * Reads a value as a person writes it on a schematic: 4.7k, 250m, 20 mA, 1.5e-3.
 * Returns undefined for an empty field. Prefixes are case-sensitive, as in SI:
 * m is milli and M is mega.
 */
export function readQuantity(text: string, quantity: Quantity): number | undefined {
  let body = text.trim();
  if (!body) return undefined;
  const lower = body.toLowerCase();
  const unit = UNIT_WORDS[quantity].find((word) => lower.endsWith(word));
  if (unit) body = body.slice(0, body.length - unit.length).trim();
  const match = PREFIX_PATTERN.exec(body);
  const number = match ? readNumber(match[1] ?? '') : undefined;
  if (!match || number === undefined) {
    throw new ToolError(s.notANumber(NAME[quantity], text.trim()), { detail: s.notANumberDetail });
  }
  const power = PREFIX_POWER[match[2] ?? ''] ?? 0;
  // Scale by dividing or multiplying a whole power of ten, so 4.7k is exactly 4700.
  const value = power < 0 ? number / 10 ** -power : number * 10 ** power;
  if (!Number.isFinite(value)) throw new ToolError(s.tooLarge);
  return value;
}

/** Works out all four values from any two of them. */
export function solve(known: Partial<Values>): Values {
  const given = QUANTITIES.filter((q) => known[q] !== undefined);
  if (given.length !== 2) {
    throw new ToolError(s.needTwo, { detail: s.needTwoDetail(given.length) });
  }
  const { voltage: v, current: i, resistance: r, power: p } = known;
  if (r !== undefined && !(r > 0)) {
    throw new ToolError(s.resistancePositive, { detail: s.resistancePositiveDetail });
  }
  if (p !== undefined && p < 0) {
    throw new ToolError(s.powerNegative, { detail: s.powerNegativeDetail });
  }
  let result: Values;
  if (v !== undefined && i !== undefined) {
    if (i === 0) throw new ToolError(s.zeroCurrent, { detail: s.zeroCurrentDetail });
    if (v === 0) throw new ToolError(s.resistancePositive, { detail: s.resistancePositiveDetail });
    if (v < 0 !== i < 0) throw new ToolError(s.oppositeSigns, { detail: s.oppositeSignsDetail });
    result = { voltage: v, current: i, resistance: v / i, power: v * i };
  } else if (v !== undefined && r !== undefined) {
    result = { voltage: v, current: v / r, resistance: r, power: (v * v) / r };
  } else if (v !== undefined && p !== undefined) {
    if (v === 0) throw new ToolError(s.zeroVoltage, { detail: s.zeroVoltageDetail });
    if (p === 0) throw new ToolError(s.powerPositive);
    result = { voltage: v, current: p / v, resistance: (v * v) / p, power: p };
  } else if (i !== undefined && r !== undefined) {
    result = { voltage: i * r, current: i, resistance: r, power: i * i * r };
  } else if (i !== undefined && p !== undefined) {
    if (i === 0) throw new ToolError(s.zeroCurrent, { detail: s.zeroCurrentDetail });
    if (p === 0) throw new ToolError(s.powerPositive);
    result = { voltage: p / i, current: i, resistance: p / (i * i), power: p };
  } else {
    // Resistance and power: the positive square roots.
    const rr = r ?? 1;
    const pp = p ?? 0;
    result = {
      voltage: Math.sqrt(pp * rr),
      current: Math.sqrt(pp / rr),
      resistance: rr,
      power: pp,
    };
  }
  for (const q of QUANTITIES) {
    if (!Number.isFinite(result[q])) throw new ToolError(s.tooLarge);
    result[q] = tidy(result[q]);
  }
  return result;
}

const PREFIXES: Record<number, string> = {
  [-12]: 'p',
  [-9]: 'n',
  [-6]: 'µ',
  [-3]: 'm',
  0: '',
  3: 'k',
  6: 'M',
  9: 'G',
  12: 'T',
};

/** 0.0255319 A → "25.5319 mA": six significant figures and the nearest SI prefix. */
export function engineering(value: number, unit: string, digits = 6): string {
  if (value === 0) return code`0 ${unit}`;
  let power = Math.floor(Math.log10(Math.abs(value)) / 3) * 3;
  power = Math.min(12, Math.max(-12, power));
  let mantissa = Number((value / 10 ** power).toPrecision(digits));
  if (Math.abs(mantissa) >= 1000 && power < 12) {
    power += 3;
    mantissa = Number((value / 10 ** power).toPrecision(digits));
  }
  return code`${String(mantissa)} ${PREFIXES[power] ?? ''}${unit}`;
}

export function calculate(inputs: Inputs): Readout {
  const known: Partial<Values> = {};
  for (const q of QUANTITIES) {
    const value = readQuantity(inputs[q], q);
    if (value !== undefined) known[q] = value;
  }
  const values = solve(known);
  const shown = (q: Quantity) => engineering(values[q], SYMBOL[q]);
  const solvedBy: Record<Quantity, string> = formulasFor(known);
  const notes: ReadoutSection[] =
    values.voltage < 0 ? [{ kind: 'note', tone: 'info', text: s.negativeNote }] : [];
  return {
    summary: {
      tone: 'ok',
      text: s.summary(shown('voltage'), shown('current'), shown('resistance'), shown('power')),
    },
    sections: [
      {
        kind: 'stats',
        stats: QUANTITIES.map((q) => ({
          label: NAME[q],
          value: shown(q),
          hint: known[q] === undefined ? s.solved(solvedBy[q]) : s.given,
        })),
      },
      ...notes,
      {
        kind: 'rows',
        title: s.exact,
        rows: QUANTITIES.map((q) => ({
          label: NAME[q],
          value: code`${formatReal(values[q])} ${SYMBOL[q]}`,
          mono: true,
          copy: true,
        })),
      },
    ],
  };
}

/** The formula used for each value that was worked out, written in symbols. */
function formulasFor(known: Partial<Values>): Record<Quantity, string> {
  const has = (q: Quantity) => known[q] !== undefined;
  const voltage = has('current')
    ? has('resistance')
      ? code`V = I × R`
      : code`V = P / I`
    : code`V = √(P × R)`;
  const current = has('voltage')
    ? has('resistance')
      ? code`I = V / R`
      : code`I = P / V`
    : code`I = √(P / R)`;
  const resistance = has('voltage')
    ? has('current')
      ? code`R = V / I`
      : code`R = V² / P`
    : code`R = P / I²`;
  const power = has('voltage')
    ? has('current')
      ? code`P = V × I`
      : code`P = V² / R`
    : code`P = I² × R`;
  return { voltage, current, resistance, power };
}
