import { secureRandomBelow, type RandomBelow } from '@/engines/random-draw';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { s } from './strings';

export const MAX_DICE = 1000;
export const MAX_SIDES = 1_000_000;
export const MAX_TERMS = 20;
export const MAX_CONSTANT = 1_000_000_000;
export const MAX_COINS = 1000;
export const MAX_NOTATION = 200;

export type DiceTerm = {
  kind: 'dice';
  sign: 1 | -1;
  count: number;
  sides: number;
  /** Keep only the highest or lowest `keep` dice. */
  keep?: { which: 'high' | 'low'; count: number };
  /** The term as written, for messages. */
  source: string;
};
export type ConstantTerm = { kind: 'constant'; sign: 1 | -1; value: number };
export type Term = DiceTerm | ConstantTerm;

const TERM = /^(\d*)d(\d+|%)(?:(kh|kl|k)(\d+))?$|^(\d+)$/;

/** Parses notation such as "4d6kh3 + 1d8 - 2". Case and spaces do not matter. */
export function parseNotation(notation: string): Term[] {
  const text = notation.toLowerCase().replace(/\s+/g, '').replace(/[−–]/g, '-');
  if (!text) throw new ToolError(s.enterNotation);
  if (text.length > MAX_NOTATION) throw new ToolError(s.tooManyTerms(MAX_TERMS));
  const pieces = text.match(/[+-]?[^+-]*/g)?.filter(Boolean) ?? [];
  if (pieces.length > MAX_TERMS) throw new ToolError(s.tooManyTerms(MAX_TERMS));
  const terms: Term[] = [];
  let totalDice = 0;
  for (const piece of pieces) {
    const sign = piece.startsWith('-') ? -1 : 1;
    const body = piece.replace(/^[+-]/, '');
    const match = TERM.exec(body);
    if (!match) throw new ToolError(s.unreadable(piece), { detail: s.unreadableDetail });
    const [, count, sides, keepKind, keepCount, constant] = match;
    if (constant !== undefined) {
      const value = Number(constant);
      if (value > MAX_CONSTANT) throw new ToolError(s.hugeNumber(formatNumber(MAX_CONSTANT)));
      terms.push({ kind: 'constant', sign, value });
      continue;
    }
    const diceCount = count ? Number(count) : 1;
    const sideCount = sides === '%' ? 100 : Number(sides);
    if (diceCount < 1 || diceCount > MAX_DICE)
      throw new ToolError(s.badCount(formatNumber(MAX_DICE)));
    if (sideCount < 1 || sideCount > MAX_SIDES)
      throw new ToolError(s.badSides(formatNumber(MAX_SIDES)));
    totalDice += diceCount;
    if (totalDice > MAX_DICE) throw new ToolError(s.badCount(formatNumber(MAX_DICE)));
    const term: DiceTerm = { kind: 'dice', sign, count: diceCount, sides: sideCount, source: body };
    if (keepKind) {
      const kept = Number(keepCount);
      if (kept < 1 || kept > diceCount) throw new ToolError(s.badKeep(body));
      term.keep = { which: keepKind === 'kl' ? 'low' : 'high', count: kept };
    }
    terms.push(term);
  }
  return terms;
}

export type RolledTerm =
  | { kind: 'dice'; sign: 1 | -1; rolls: number[]; kept: boolean[]; subtotal: number }
  | { kind: 'constant'; sign: 1 | -1; value: number };

export type Roll = { total: number; terms: RolledTerm[] };

/** Marks which dice count: the highest or lowest `keep`, earliest first among equals. */
function keptMask(rolls: number[], keep: DiceTerm['keep']): boolean[] {
  if (!keep) return rolls.map(() => true);
  const order = rolls
    .map((value, index) => ({ value, index }))
    .sort(
      (a, b) =>
        (keep.which === 'high' ? b.value - a.value : a.value - b.value) || a.index - b.index,
    );
  const mask = rolls.map(() => false);
  for (const { index } of order.slice(0, keep.count)) mask[index] = true;
  return mask;
}

export function rollTerms(terms: Term[], random: RandomBelow = secureRandomBelow): Roll {
  let total = 0;
  const rolled: RolledTerm[] = terms.map((term) => {
    if (term.kind === 'constant') {
      total += term.sign * term.value;
      return term;
    }
    const rolls = Array.from({ length: term.count }, () => 1 + random(term.sides));
    const kept = keptMask(rolls, term.keep);
    const subtotal = rolls.reduce((sum, value, i) => sum + (kept[i] ? value : 0), 0);
    total += term.sign * subtotal;
    return { kind: 'dice', sign: term.sign, rolls, kept, subtotal };
  });
  return { total, terms: rolled };
}

/** "13 = [4, 6] + 3", dropped dice in parentheses. */
export function formatRoll(roll: Roll): string {
  const parts = roll.terms.map((term, index) => {
    const body =
      term.kind === 'constant'
        ? String(term.value)
        : `[${term.rolls.map((value, i) => (term.kept[i] ? String(value) : `(${value})`)).join(', ')}]`;
    if (index === 0) return term.sign < 0 ? `−${body}` : body;
    return `${term.sign < 0 ? '−' : '+'} ${body}`;
  });
  return `${roll.total} = ${parts.join(' ')}`;
}

export function rollDice(notation: string, random: RandomBelow = secureRandomBelow): string {
  return formatRoll(rollTerms(parseNotation(notation), random));
}

export function flipCoins(count: number, random: RandomBelow = secureRandomBelow): string {
  if (!Number.isInteger(count) || count < 1 || count > MAX_COINS) {
    throw new ToolError(s.badCoins(formatNumber(MAX_COINS)));
  }
  const flips = Array.from({ length: count }, () => random(2) === 0);
  if (count === 1) return flips[0] ? s.heads : s.tails;
  const heads = flips.filter(Boolean).length;
  const sequence = flips.map((head) => (head ? s.headsShort : s.tailsShort)).join(' ');
  return s.coinSummary(heads, count - heads, sequence);
}

export type DiceOptions = { mode: 'dice' | 'coins'; notation: string; coins: number };

export function roll(options: DiceOptions, random: RandomBelow = secureRandomBelow): string {
  return options.mode === 'coins'
    ? flipCoins(options.coins, random)
    : rollDice(options.notation, random);
}

/** Lowest and highest total, and the average when no dice are dropped. */
export function totalRange(terms: Term[]): { min: number; max: number; average: number | null } {
  let min = 0;
  let max = 0;
  let average: number | null = 0;
  for (const term of terms) {
    if (term.kind === 'constant') {
      min += term.sign * term.value;
      max += term.sign * term.value;
      if (average !== null) average += term.sign * term.value;
      continue;
    }
    const counted = term.keep ? term.keep.count : term.count;
    const low = counted;
    const high = counted * term.sides;
    if (term.sign > 0) {
      min += low;
      max += high;
    } else {
      min -= high;
      max -= low;
    }
    if (term.keep) average = null;
    else if (average !== null) average += (term.sign * term.count * (term.sides + 1)) / 2;
  }
  return { min, max, average };
}

/** One line on what the notation can produce, or null when it does not parse. */
export function describeDice(options: DiceOptions): string | null {
  if (options.mode !== 'dice') return null;
  try {
    const terms = parseNotation(options.notation);
    const { min, max, average } = totalRange(terms);
    const range =
      average === null
        ? s.range(formatNumber(min), formatNumber(max))
        : s.rangeAverage(formatNumber(min), formatNumber(max), formatNumber(average, 2));
    return terms.some((term) => term.kind === 'dice' && term.keep) ? s.withDropped(range) : range;
  } catch {
    return null;
  }
}
