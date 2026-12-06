import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';
import type words from './words.json';

/*
 * The word lists in words.json were written for this tool. Names are common given names and
 * surnames from many languages; places are real cities with their countries. Nothing there
 * identifies a real person or business, and emails use the reserved example.* domains.
 */
export type Words = typeof words;

export type Value = string | number | boolean | null;
/** How a column is typed in SQL and TypeScript. */
export type ValueKind = 'integer' | 'decimal' | 'boolean' | 'text' | 'date' | 'datetime';

export type Random = () => number;

/** Per-row state, so a row's name, email and username describe the same person. */
export type RowContext = {
  index: number;
  random: Random;
  words: Words;
  person: () => { first: string; last: string };
  place: () => string[];
};

export type Column = {
  name: string;
  type: string;
  kind: ValueKind;
  optional: boolean;
  make: (row: RowContext) => Value;
};

export const MAX_COLUMNS = 60;
const OPTIONAL_NULL_SHARE = 0.2;
const MAX_ABS = 1e15;

export function pick<T>(random: Random, list: readonly T[]): T {
  const item = list[Math.floor(random() * list.length)];
  if (item === undefined) throw new Error('empty list');
  return item;
}

export function int(random: Random, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

function decimal(random: Random, min: number, max: number, places: number): number {
  const scale = 10 ** places;
  const value = Math.round((min + random() * (max - min)) * scale) / scale;
  return Math.min(max, Math.max(min, value));
}

const ASCII = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z]/g, '');

function hex(random: Random, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) out += Math.floor(random() * 16).toString(16);
  return out;
}

function sentence(random: Random, words: Words): string {
  const text = Array.from({ length: int(random, 6, 12) }, () =>
    pick(random, words.loremWords),
  ).join(' ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

const DAY_MS = 86_400_000;

function parseDay(text: string, line: number): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const time = match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : NaN;
  if (!match || Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== text) {
    throw new ToolError(s.badDate(text, line));
  }
  return time;
}

function parseNumber(text: string, line: number): number {
  const value = Number(text);
  if (text.trim() === '' || !Number.isFinite(value) || Math.abs(value) > MAX_ABS) {
    throw new ToolError(s.badNumber(text, line));
  }
  return value;
}

type Factory = {
  kind: ValueKind;
  /** Builds the value maker from the arguments in parentheses. */
  build: (args: string[], line: number) => (row: RowContext) => Value;
};

function noArgs(make: (row: RowContext) => Value, kind: ValueKind = 'text'): Factory {
  return {
    kind,
    build: (args, line) => {
      if (args.length > 0) throw new ToolError(s.noArguments(line));
      return make;
    },
  };
}

function range(
  defaults: [number, number],
  line: number,
  args: string[],
  whole: boolean,
): [number, number] {
  if (args.length !== 0 && args.length !== 2) throw new ToolError(s.needsRange(line));
  const [min, max] = args.length === 2 ? args.map((arg) => parseNumber(arg, line)) : defaults;
  if (min === undefined || max === undefined || min > max) throw new ToolError(s.minAboveMax(line));
  if (whole && (!Number.isInteger(min) || !Number.isInteger(max)))
    throw new ToolError(s.wholeNumbers(line));
  return [min, max];
}

function dateRange(args: string[], line: number, defaults: [string, string]): [number, number] {
  if (args.length !== 0 && args.length !== 2) throw new ToolError(s.needsDates(line));
  const [from, to] = (args.length === 2 ? args : defaults).map((arg) => parseDay(arg, line));
  if (from === undefined || to === undefined || from > to) throw new ToolError(s.minAboveMax(line));
  return [from, to];
}

export const TYPES: Record<string, Factory> = {
  id: noArgs((row) => row.index + 1, 'integer'),
  uuid: noArgs(({ random }) => {
    const h = hex(random, 32);
    const variant = '89ab'[Math.floor(random() * 4)] ?? '8';
    return code`${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
  }),
  firstName: noArgs((row) => row.person().first),
  lastName: noArgs((row) => row.person().last),
  fullName: noArgs((row) => {
    const { first, last } = row.person();
    return code`${first} ${last}`;
  }),
  email: noArgs((row) => {
    const { first, last } = row.person();
    return code`${ASCII(first).toLowerCase()}.${ASCII(last).toLowerCase()}${int(row.random, 1, 99)}@${pick(row.random, row.words.emailDomains)}`;
  }),
  username: noArgs((row) => {
    const { first, last } = row.person();
    return code`${ASCII(first).toLowerCase()}${ASCII(last).charAt(0).toLowerCase()}${int(row.random, 10, 999)}`;
  }),
  phone: noArgs(
    ({ random }) =>
      code`(${int(random, 201, 989)}) 555-01${String(int(random, 0, 99)).padStart(2, '0')}`,
  ),
  company: noArgs(
    ({ random, words }) =>
      code`${pick(random, words.companyWords)} ${pick(random, words.companyKinds)}`,
  ),
  jobTitle: noArgs(({ random, words }) => pick(random, words.jobTitles)),
  street: noArgs(
    ({ random, words }) =>
      code`${int(random, 1, 240)} ${pick(random, words.streets)} ${pick(random, words.streetKinds)}`,
  ),
  city: noArgs((row) => row.place()[0] ?? ''),
  country: noArgs((row) => row.place()[1] ?? ''),
  countryCode: noArgs((row) => row.place()[2] ?? ''),
  postcode: noArgs(({ random }) => String(int(random, 0, 99_999)).padStart(5, '0')),
  latitude: noArgs(({ random }) => decimal(random, -90, 90, 6), 'decimal'),
  longitude: noArgs(({ random }) => decimal(random, -180, 180, 6), 'decimal'),
  product: noArgs(
    ({ random, words }) =>
      code`${pick(random, words.productAdjectives)} ${pick(random, words.productMaterials)} ${pick(random, words.productNouns)}`,
  ),
  sku: noArgs(({ random }) => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 6; i++) out += chars[Math.floor(random() * chars.length)] ?? 'A';
    return code`SKU-${out}`;
  }),
  word: noArgs(({ random, words }) => pick(random, words.loremWords)),
  sentence: noArgs(({ random, words }) => sentence(random, words)),
  paragraph: noArgs(({ random, words }) =>
    Array.from({ length: int(random, 3, 5) }, () => sentence(random, words)).join(' '),
  ),
  url: noArgs(
    ({ random, words }) =>
      code`https://example.com/${pick(random, words.loremWords)}-${pick(random, words.loremWords)}`,
  ),
  ipv4: noArgs(
    ({ random }) =>
      code`${pick(random, ['192.0.2', '198.51.100', '203.0.113'])}.${int(random, 1, 254)}`,
  ),
  color: noArgs(({ random }) => code`#${hex(random, 6)}`),
  currency: noArgs(({ random, words }) => pick(random, words.currencies)),
  boolean: {
    kind: 'boolean',
    build: (args, line) => {
      if (args.length > 1) throw new ToolError(s.needsPercent(line));
      const percent = args.length === 1 ? parseNumber(args[0] ?? '', line) : 50;
      if (percent < 0 || percent > 100) throw new ToolError(s.needsPercent(line));
      return ({ random }) => random() * 100 < percent;
    },
  },
  integer: {
    kind: 'integer',
    build: (args, line) => {
      const [min, max] = range([0, 1000], line, args, true);
      return ({ random }) => int(random, min, max);
    },
  },
  decimal: {
    kind: 'decimal',
    build: (args, line) => {
      if (args.length === 3) {
        const places = parseNumber(args[2] ?? '', line);
        if (!Number.isInteger(places) || places < 0 || places > 6)
          throw new ToolError(s.badPlaces(line));
        const [min, max] = range([0, 0], line, args.slice(0, 2), false);
        return ({ random }) => decimal(random, min, max, places);
      }
      const [min, max] = range([0, 1000], line, args, false);
      return ({ random }) => decimal(random, min, max, 2);
    },
  },
  price: {
    kind: 'decimal',
    build: (args, line) => {
      const [min, max] = range([1, 500], line, args, false);
      return ({ random }) => decimal(random, min, max, 2);
    },
  },
  date: {
    kind: 'date',
    build: (args, line) => {
      const [from, to] = dateRange(args, line, ['2020-01-01', '2025-12-31']);
      return ({ random }) =>
        new Date(from + int(random, 0, (to - from) / DAY_MS) * DAY_MS).toISOString().slice(0, 10);
    },
  },
  datetime: {
    kind: 'datetime',
    build: (args, line) => {
      const [from, to] = dateRange(args, line, ['2020-01-01', '2025-12-31']);
      const seconds = (to - from) / 1000 + 86_399;
      return ({ random }) =>
        `${new Date(from + int(random, 0, seconds) * 1000).toISOString().slice(0, 19)}Z`;
    },
  },
  oneOf: {
    kind: 'text',
    build: (args, line) => {
      const choices = args.filter((arg) => arg !== '');
      if (choices.length === 0) throw new ToolError(s.needsChoices(line));
      return ({ random }) => pick(random, choices);
    },
  },
  words: {
    kind: 'text',
    build: (args, line) => {
      const count = args.length === 0 ? 3 : parseNumber(args[0] ?? '', line);
      if (args.length > 1 || !Number.isInteger(count) || count < 1 || count > 50) {
        throw new ToolError(s.needsCount(line));
      }
      return ({ random, words }) =>
        Array.from({ length: count }, () => pick(random, words.loremWords)).join(' ');
    },
  },
};

export const TYPE_NAMES = Object.keys(TYPES);

const LINE = /^([^:#]*[^:#\s])\s*:\s*([A-Za-z][A-Za-z0-9]*)\s*(?:\((.*)\))?\s*(\?)?\s*$/;

function splitArgs(text: string | undefined): string[] {
  if (text === undefined || text.trim() === '') return [];
  return text.split(',').map((arg) => arg.trim());
}

function column(
  name: string,
  typeText: string,
  argsText: string | undefined,
  optional: boolean,
  line: number,
): Column {
  const lowered = typeText.toLowerCase();
  const type = TYPE_NAMES.find((candidate) => candidate.toLowerCase() === lowered);
  const factory = type === undefined ? undefined : TYPES[type];
  if (type === undefined || factory === undefined)
    throw new ToolError(s.unknownType(typeText, line), {
      detail: s.knownTypes(TYPE_NAMES.join(', ')),
    });
  return {
    name,
    type,
    kind: factory.kind,
    optional,
    make: factory.build(splitArgs(argsText), line),
  };
}

/**
 * Reads a schema: one `name: type` per line, with optional arguments in
 * parentheses and a trailing ? for a column that is sometimes null. A JSON
 * object of names to types is read the same way.
 */
export function parseSchema(text: string): Column[] {
  const columns: Column[] = [];
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (error) {
      throw new ToolError(s.badJsonSchema, {
        detail: error instanceof Error ? error.message : undefined,
      });
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
      throw new ToolError(s.badJsonSchema);
    let line = 0;
    for (const [name, value] of Object.entries(parsed)) {
      line++;
      if (typeof value !== 'string') throw new ToolError(s.badJsonSchema);
      const match = /^\s*([A-Za-z][A-Za-z0-9]*)\s*(?:\((.*)\))?\s*(\?)?\s*$/.exec(value);
      if (!match) throw new ToolError(s.badLine(line));
      columns.push(column(name.trim(), match[1] ?? '', match[2], match[3] === '?', line));
    }
  } else {
    text.split('\n').forEach((raw, index) => {
      const content = raw.trim();
      if (content === '' || content.startsWith('#')) return;
      const match = LINE.exec(content);
      if (!match) throw new ToolError(s.badLine(index + 1), { detail: s.lineHelp });
      columns.push(
        column((match[1] ?? '').trim(), match[2] ?? '', match[3], match[4] === '?', index + 1),
      );
    });
  }
  if (columns.length === 0) throw new ToolError(s.noColumns);
  if (columns.length > MAX_COLUMNS) throw new ToolError(s.tooManyColumns(MAX_COLUMNS));
  const seen = new Set<string>();
  for (const { name } of columns) {
    if (name === '') throw new ToolError(s.emptyName);
    if (seen.has(name)) throw new ToolError(s.duplicateName(name));
    seen.add(name);
  }
  return columns;
}

/** A small seeded generator (mulberry32): the same seed always gives the same data. */
export function seeded(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function generateRows(
  columns: Column[],
  count: number,
  random: Random,
  words: Words,
): Value[][] {
  const rows: Value[][] = [];
  for (let index = 0; index < count; index++) {
    let person: { first: string; last: string } | undefined;
    let place: string[] | undefined;
    const context: RowContext = {
      index,
      random,
      words,
      person: () =>
        (person ??= { first: pick(random, words.firstNames), last: pick(random, words.lastNames) }),
      place: () => (place ??= pick(random, words.places)),
    };
    rows.push(
      columns.map((col) =>
        col.optional && random() < OPTIONAL_NULL_SHARE ? null : col.make(context),
      ),
    );
  }
  return rows;
}
