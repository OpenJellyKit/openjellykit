import { ToolError } from '@/lib/errors';
import { formatFixed } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { MAX_PEOPLE, type Options } from './options';
import { s } from './strings';

/** Largest food-and-drink total accepted, in cents: one billion in whole units. */
export const MAX_SUBTOTAL_CENTS = 100_000_000_000;

export type Share = {
  /** The person's name; absent in an even split. */
  name?: string;
  /** How many people pay exactly this share (always 1 in a split by item). */
  count: number;
  /** Food and drink, in cents, including their part of any shared items. */
  food: number;
  /** Their part of the tax and tip, in cents. */
  extras: number;
  /** What they pay, in cents, after any rounding up. */
  pays: number;
};

export type Split = {
  subtotal: number;
  tax: number;
  tip: number;
  total: number;
  /** Sum of every share paid; above `total` only when shares are rounded up. */
  collected: number;
  people: number;
  shares: Share[];
};

type Person = { name: string; own: number };

/**
 * Splits `total` into integer parts in proportion to `weights` that add up to `total` exactly.
 * Leftover units go to the largest remainders, ties to the earlier entry. BigInt keeps the
 * products exact for bills in the billions of cents.
 */
export function allocate(total: number, weights: readonly number[]): number[] {
  if (weights.length === 0) return [];
  const sum = weights.reduce((a, b) => a + b, 0);
  const effective = sum > 0 ? weights : weights.map(() => 1);
  const weightSum = BigInt(sum > 0 ? sum : weights.length);
  const whole = BigInt(total);
  const parts = effective.map((w) => (whole * BigInt(w)) / weightSum);
  const remainders = effective.map((w, i) => ({ i, r: (whole * BigInt(w)) % weightSum }));
  let left = Number(whole - parts.reduce((a, b) => a + b, 0n));
  remainders.sort((a, b) => (a.r === b.r ? a.i - b.i : a.r > b.r ? -1 : 1));
  const result = parts.map(Number);
  for (const { i } of remainders) {
    if (left <= 0) break;
    result[i] = (result[i] ?? 0) + 1;
    left -= 1;
  }
  return result;
}

/** `cents * percent / 100`, rounded half up, with float noise removed first. */
function percentOf(cents: number, percent: number): number {
  return Math.round(Number(((cents * percent) / 100).toPrecision(12)));
}

const toCents = (amount: number) => Math.round(Number((amount * 100).toPrecision(15)));

const CURRENCY_EDGES = /^\p{Sc}+|\p{Sc}+$/gu;
const PRICE = /^(?:\d+(?:\.\d*)?|\.\d+)$/;

/** Reads "Name: 12.50 + 4" lines. Lines with the same name (any case) are one person. */
export function parseItems(text: string): { people: Person[]; shared: number } {
  const people = new Map<string, Person>();
  let shared = 0;
  let sawShared = false;
  const sharedKey = s.sharedName.toLocaleLowerCase();
  const lines = text.split(/\r\n|\r|\n/);
  lines.forEach((raw, index) => {
    const line = raw.trim();
    if (line === '') return;
    const lineNo = index + 1;
    const colon = line.indexOf(':');
    if (colon === -1) throw new ToolError(s.needsColon(lineNo));
    const name = line.slice(0, colon).trim().normalize('NFC');
    if (name === '') throw new ToolError(s.needsName(lineNo));
    let cents = 0;
    for (const piece of line.slice(colon + 1).split(/[+\s]+/)) {
      if (piece === '') continue;
      const token = piece.replace(CURRENCY_EDGES, '');
      if (piece.includes(',')) throw new ToolError(s.hasComma(lineNo, piece));
      if (!PRICE.test(token)) throw new ToolError(s.notAnAmount(lineNo, piece));
      cents += toCents(Number(token));
      if (cents > MAX_SUBTOTAL_CENTS) throw new ToolError(s.tooLarge(money(MAX_SUBTOTAL_CENTS)));
    }
    const key = name.toLocaleLowerCase();
    if (key === sharedKey) {
      sawShared = true;
      shared += cents;
      return;
    }
    const existing = people.get(key);
    if (existing) existing.own += cents;
    else people.set(key, { name, own: cents });
  });
  if (people.size === 0) throw new ToolError(sawShared ? s.onlyShared : s.enterItems);
  if (people.size > MAX_PEOPLE) throw new ToolError(s.tooManyPeople(MAX_PEOPLE));
  return { people: [...people.values()], shared };
}

function charges(subtotal: number, options: Options): { tax: number; tip: number } {
  if (!Number.isFinite(options.tax) || options.tax < 0 || options.tax > 100) {
    throw new ToolError(s.taxRange);
  }
  if (!Number.isFinite(options.tip) || options.tip < 0 || options.tip > 100) {
    throw new ToolError(s.tipRange);
  }
  const tax = percentOf(subtotal, options.tax);
  const tip = percentOf(options.tipOn === 'total' ? subtotal + tax : subtotal, options.tip);
  return { tax, tip };
}

const roundUpToWhole = (cents: number) => Math.ceil(cents / 100) * 100;

function splitEvenly(options: Options): Split {
  if (!Number.isFinite(options.subtotal) || options.subtotal <= 0) {
    throw new ToolError(s.enterSubtotal);
  }
  const subtotal = toCents(options.subtotal);
  if (subtotal <= 0) throw new ToolError(s.enterSubtotal);
  if (subtotal > MAX_SUBTOTAL_CENTS) throw new ToolError(s.tooLarge(money(MAX_SUBTOTAL_CENTS)));
  const n = options.people;
  if (!Number.isFinite(n) || n < 1) throw new ToolError(s.enterPeople);
  if (!Number.isInteger(n)) throw new ToolError(s.peopleWhole);
  if (n > MAX_PEOPLE) throw new ToolError(s.tooManyPeople(MAX_PEOPLE));

  const { tax, tip } = charges(subtotal, options);
  const total = subtotal + tax + tip;
  const ones = Array.from({ length: n }, () => 1);
  const food = allocate(subtotal, ones);
  const totals = allocate(total, ones);
  const whole = options.rounding === 'whole';
  const evenWhole = roundUpToWhole(Math.ceil(total / n));

  const shares: Share[] = [];
  totals.forEach((t, i) => {
    const f = food[i] ?? 0;
    const share = { count: 1, food: f, extras: t - f, pays: whole ? evenWhole : t };
    const last = shares[shares.length - 1];
    if (last && last.food === share.food && last.extras === share.extras) last.count += 1;
    else shares.push(share);
  });
  return { subtotal, tax, tip, total, collected: whole ? evenWhole * n : total, people: n, shares };
}

function splitByItem(options: Options): Split {
  const { people, shared } = parseItems(options.items);
  const sharedParts = allocate(
    shared,
    people.map(() => 1),
  );
  const food = people.map((p, i) => p.own + (sharedParts[i] ?? 0));
  const subtotal = food.reduce((a, b) => a + b, 0);
  if (subtotal <= 0) throw new ToolError(s.itemsZero);
  if (subtotal > MAX_SUBTOTAL_CENTS) throw new ToolError(s.tooLarge(money(MAX_SUBTOTAL_CENTS)));

  const { tax, tip } = charges(subtotal, options);
  const total = subtotal + tax + tip;
  // Allocating the grand total (not tax and tip separately) keeps every share within a cent of
  // its exact proportion and never below the person's own food.
  const totals = allocate(total, food);
  const whole = options.rounding === 'whole';
  const shares = people.map((p, i): Share => {
    const f = food[i] ?? 0;
    const t = totals[i] ?? 0;
    return { name: p.name, count: 1, food: f, extras: t - f, pays: whole ? roundUpToWhole(t) : t };
  });
  const collected = shares.reduce((a, sh) => a + sh.pays, 0);
  return { subtotal, tax, tip, total, collected, people: people.length, shares };
}

export function splitBill(options: Options): Split {
  return options.mode === 'items' ? splitByItem(options) : splitEvenly(options);
}

export function money(cents: number): string {
  return formatFixed(cents / 100, 2);
}

export function splitReadout(options: Options): Readout {
  const split = splitBill(options);
  const even = options.mode !== 'items';
  const payValues = split.shares.map((sh) => sh.pays);
  const high = Math.max(...payValues);
  const low = Math.min(...payValues);

  const summary = even
    ? high === low
      ? s.eachPays(money(high))
      : s.unevenPays(money(high), money(low))
    : s.splitBetween(money(split.total), s.people(split.people));

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        even
          ? { label: s.perPerson, value: money(high) }
          : { label: s.totalBill, value: money(split.total) },
        ...(even ? [{ label: s.totalBill, value: money(split.total) }] : []),
        { label: s.subtotal, value: money(split.subtotal) },
        { label: s.tax, value: money(split.tax) },
        { label: s.tip, value: money(split.tip) },
        ...(split.collected > split.total
          ? [{ label: s.collected, value: money(split.collected) }]
          : []),
      ],
    },
    {
      kind: 'table',
      title: s.shares,
      columns: [even ? s.howMany : s.person, s.food, s.taxAndTip, s.pays],
      rows: split.shares.map((sh) => [
        even ? String(sh.count) : (sh.name ?? ''),
        money(sh.food),
        money(sh.extras),
        money(sh.pays),
      ]),
      numeric: even ? [0, 1, 2, 3] : [1, 2, 3],
    },
  ];
  if (split.collected > split.total) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.extraCollected(money(split.collected - split.total)),
    });
  }
  if (!even && split.tax + split.tip > 0) {
    sections.push({ kind: 'note', tone: 'neutral', text: s.proportionalNote });
  }
  if (options.rounding !== 'whole') {
    sections.push({ kind: 'note', tone: 'neutral', text: s.centsNote });
  }

  return { summary: { tone: 'ok', text: summary }, sections };
}
