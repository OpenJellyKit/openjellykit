import { sample, secureRandomBelow, type RandomBelow } from '@/engines/random-draw';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { s } from './strings';

export const MAX_ENTRIES = 10_000;
export const MAX_TEXT = 200_000;

export type PickOptions = {
  entries: string;
  splitOn: 'lines' | 'commas';
  mode: 'pick' | 'shuffle';
  count: number;
  merge: boolean;
  numbered: boolean;
};

/** The entries as written, trimmed, blanks dropped; duplicates merged when asked. */
export function parseEntries(
  text: string,
  splitOn: PickOptions['splitOn'],
  merge: boolean,
): string[] {
  const parts = text.split(splitOn === 'lines' ? /\r\n|\r|\n/ : /,|\r\n|\r|\n/);
  const entries: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const entry = part.trim();
    if (!entry) continue;
    if (merge) {
      // Merged on a normalised form so "Tomás" typed two ways counts once.
      const key = entry.normalize('NFC').toLocaleLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
    }
    entries.push(entry);
  }
  if (entries.length === 0) throw new ToolError(s.noEntries);
  if (entries.length > MAX_ENTRIES) throw new ToolError(s.tooMany(formatNumber(MAX_ENTRIES)));
  return entries;
}

export function pickEntries(
  options: PickOptions,
  random: RandomBelow = secureRandomBelow,
): string[] {
  const entries = parseEntries(options.entries, options.splitOn, options.merge);
  if (options.mode === 'shuffle') return sample(entries, entries.length, random);
  const { count } = options;
  if (!Number.isInteger(count) || count < 1) throw new ToolError(s.badCount);
  if (count > entries.length) {
    throw new ToolError(s.notEnough(formatNumber(count), formatNumber(entries.length)));
  }
  return sample(entries, count, random);
}

export function runPicker(options: PickOptions, random: RandomBelow = secureRandomBelow): string {
  const chosen = pickEntries(options, random);
  return (options.numbered ? chosen.map((entry, i) => s.numberedLine(i + 1, entry)) : chosen).join(
    '\n',
  );
}

/** One line on what was drawn, or null while the options are not valid. */
export function describePick(options: PickOptions): string | null {
  try {
    const available = parseEntries(options.entries, options.splitOn, options.merge).length;
    return options.mode === 'shuffle'
      ? s.shuffledSummary(formatNumber(available))
      : s.pickedSummary(formatNumber(Math.min(options.count, available)), formatNumber(available));
  } catch {
    return null;
  }
}
