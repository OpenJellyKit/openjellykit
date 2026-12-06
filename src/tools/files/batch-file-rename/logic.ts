import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type SourceFile = { name: string; lastModified: number };

export type PlannedName = {
  /** Position of the file in the list it came from. */
  index: number;
  from: string;
  to: string;
  /** Why the new name cannot be used, or null. */
  problem: string | null;
  /** True when another file would end up with the same name (ignoring case, as macOS and Windows do). */
  duplicate: boolean;
};

export type RenamePlan = {
  /** In numbering order, which is the order the preview shows. */
  items: PlannedName[];
  changed: number;
  /** Items that cannot be saved: a problem or a duplicate. */
  blocked: number;
};

/** Splits off the extension. A leading dot (".gitignore") is part of the name, not an extension. */
export function splitName(name: string): { base: string; extension: string } {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return { base: name, extension: '' };
  return { base: name.slice(0, dot), extension: name.slice(dot + 1) };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds the find pattern. A regular expression the person wrote is compiled
 * with the `u` flag so that it works on characters, not UTF-16 halves; a
 * plain search is escaped. Throws a ToolError with the browser's own message
 * as detail when the expression is not valid.
 */
export function compileFind(
  options: Pick<Options, 'find' | 'useRegex' | 'matchCase'>,
): RegExp | null {
  if (!options.find) return null;
  const flags = `g${options.matchCase ? '' : 'i'}u`;
  if (!options.useRegex) return new RegExp(escapeRegExp(options.find), flags);
  try {
    return new RegExp(options.find, flags);
  } catch (error) {
    throw new ToolError(s.badRegex, {
      detail: error instanceof Error ? error.message : undefined,
    });
  }
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0');
}

/** Formats a date in local time. The formats avoid characters that are not allowed in file names. */
export function formatDate(time: number, format: Options['dateFormat']): string {
  const date = new Date(time);
  const y = String(date.getFullYear());
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  switch (format) {
    case 'compact':
      return code`${y}${m}${d}`;
    case 'ymd-hm':
      return code`${y}-${m}-${d}_${pad(date.getHours())}-${pad(date.getMinutes())}`;
    case 'dmy':
      return code`${d}-${m}-${y}`;
    case 'ymd':
      return code`${y}-${m}-${d}`;
  }
}

/** Zero-padded to `digits`; a longer number is never cut. */
export function formatSequence(value: number, digits: number): string {
  return String(Math.trunc(value)).padStart(Math.max(1, Math.trunc(digits)), '0');
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** The numbering order: as added, by name in natural order (file2 before file10), or oldest first. */
export function orderFiles(files: readonly SourceFile[], order: Options['order']): number[] {
  const indexes = files.map((_, index) => index);
  if (order === 'name') {
    indexes.sort((a, b) => collator.compare(files[a]!.name, files[b]!.name) || a - b);
  } else if (order === 'modified') {
    indexes.sort(
      (a, b) =>
        files[a]!.lastModified - files[b]!.lastModified ||
        collator.compare(files[a]!.name, files[b]!.name) ||
        a - b,
    );
  }
  return indexes;
}

const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f\u007f]/gu;
const RESERVED = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i;
const encoder = new TextEncoder();

function visible(character: string): string {
  const point = character.codePointAt(0) ?? 0;
  return point < 0x20 || point === 0x7f
    ? code`U+${point.toString(16).toUpperCase().padStart(4, '0')}`
    : character;
}

/**
 * Why a name cannot be used on common file systems, or null. Checks the
 * union of what Windows, macOS and Linux refuse, so a renamed set can be
 * unpacked anywhere.
 */
export function nameProblem(name: string): string | null {
  if (name === '') return s.problemEmpty;
  if (name === '.' || name === '..') return s.problemDotName;
  const bad = [...new Set(name.match(FORBIDDEN) ?? [])];
  if (bad.length > 0) return s.problemCharacters(bad.map(visible).join(' '));
  const stem = name.split('.')[0] ?? '';
  if (RESERVED.test(stem.trimEnd())) return s.problemReserved(stem);
  if (/[. ]$/.test(name)) return s.problemTrailing;
  if (encoder.encode(name).length > 255) return s.problemTooLong;
  return null;
}

function applyCase(text: string, mode: 'keep' | 'lower' | 'upper'): string {
  if (mode === 'lower') return text.toLowerCase();
  if (mode === 'upper') return text.toUpperCase();
  return text;
}

/** How names are compared for clashes: macOS and Windows ignore case and Unicode normalisation. */
export function clashKey(name: string): string {
  return name.normalize('NFC').toLowerCase();
}

/**
 * Works out every new name. In order: find and replace on the name without
 * its extension, letter case, the number (in place of the name, or beside it),
 * the date, then prefix and suffix around the lot, and the extension last.
 * Every result is checked for characters and names file systems refuse, and
 * for two files that would end up with the same name.
 */
export function planRenames(
  files: readonly SourceFile[],
  options: Options,
  now: number = Date.now(),
): RenamePlan {
  const find = compileFind(options);
  const order = orderFiles(files, options.order);
  const separator = options.separator;
  const items: PlannedName[] = order.map((index, position) => {
    const file = files[index]!;
    const { base: originalBase, extension } = splitName(file.name);
    let base = find
      ? options.useRegex
        ? originalBase.replace(find, options.replace)
        : originalBase.replace(find, () => options.replace)
      : originalBase;
    base = applyCase(base, options.letterCase);

    if (options.numbering !== 'none') {
      const number = formatSequence(options.start + position, options.digits);
      if (options.numbering === 'replace') base = number;
      else if (options.numbering === 'before') base = `${number}${separator}${base}`;
      else base = `${base}${separator}${number}`;
    }
    if (options.date !== 'none') {
      const stamp = formatDate(
        options.dateSource === 'today' ? now : file.lastModified,
        options.dateFormat,
      );
      base =
        options.date === 'before' ? `${stamp}${separator}${base}` : `${base}${separator}${stamp}`;
    }
    base = `${options.prefix}${base}${options.suffix}`;

    const ext = applyCase(extension, options.extension);
    const to = ext ? `${base}.${ext}` : base;
    return { index, from: file.name, to, problem: nameProblem(to), duplicate: false };
  });

  const seen = new Map<string, PlannedName[]>();
  for (const item of items) {
    const key = clashKey(item.to);
    const group = seen.get(key);
    if (group) group.push(item);
    else seen.set(key, [item]);
  }
  for (const group of seen.values()) {
    if (group.length > 1) for (const item of group) item.duplicate = true;
  }

  return {
    items,
    changed: items.filter((item) => item.to !== item.from).length,
    blocked: items.filter((item) => item.problem !== null || item.duplicate).length,
  };
}

export type RenameStep = { from: string; to: string };

/**
 * The order of renames that reaches the plan in a folder without ever
 * overwriting a file. When a new name is taken by a file that is itself being
 * renamed (a swap, a shift along a sequence), every changing file first moves
 * to a unique temporary name, then to its final name. A change of letter case
 * alone also goes through a temporary name, since case-insensitive file
 * systems treat it as the same file.
 */
export function renameSteps(
  items: readonly Pick<PlannedName, 'from' | 'to'>[],
  token: string,
): RenameStep[] {
  const changing = items.filter((item) => item.to !== item.from);
  const sources = new Set(changing.map((item) => clashKey(item.from)));
  const needsTemporary = changing.some((item) => sources.has(clashKey(item.to)));
  if (!needsTemporary) return changing.map(({ from, to }) => ({ from, to }));
  const temporary = changing.map((_, i) => code`.rename-${token}-${i}`);
  return [
    ...changing.map((item, i) => ({ from: item.from, to: temporary[i]! })),
    ...changing.map((item, i) => ({ from: temporary[i]!, to: item.to })),
  ];
}

/** Files for the sample button: names a real download folder might hold, with spread-out dates. */
export function sampleSources(): SourceFile[] {
  const names = s.sampleFiles.split('|');
  return names.map((name, i) => ({
    name,
    lastModified: new Date(2025, 2, 3 + i * 4, 10 + i, 15).getTime(),
  }));
}
