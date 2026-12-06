/** Formatting helpers shared by tools and site chrome. Pure and locale-stable. */

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;

/** 1536 -> "1.5 KB". Uses binary steps (1024) with familiar unit names. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '–';
  let value = bytes;
  let unit = 0;
  // The unit is chosen after rounding, so 1023.6 B reads "1 KB", never "1024 B".
  while (unit < BYTE_UNITS.length - 1 && Number(shown(value, unit)) >= 1024) {
    value /= 1024;
    unit += 1;
  }
  return `${trimZeros(shown(value, unit))} ${BYTE_UNITS[unit]}`;
}

function shown(value: number, unit: number): string {
  if (unit === 0) return String(Math.round(value));
  return value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2);
}

function trimZeros(text: string): string {
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text;
}

/** "-0" and "-0.00" are noise from rounding a tiny negative; show them unsigned. */
function withoutNegativeZero(text: string): string {
  return /^-[0.,]+$/.test(text) ? text.slice(1) : text;
}

/** 1234567.891 -> "1,234,567.89". Always en-US so output is predictable. */
export function formatNumber(value: number, maximumFractionDigits = 2): string {
  if (!Number.isFinite(value)) return '–';
  return withoutNegativeZero(
    new Intl.NumberFormat('en-US', { maximumFractionDigits }).format(value),
  );
}

/** Like formatNumber but keeps exactly `digits` decimals: money, percentages. */
export function formatFixed(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '–';
  return withoutNegativeZero(
    new Intl.NumberFormat('en-US', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value),
  );
}

/** pluralize(1, 'file') -> "1 file"; pluralize(3, 'match', 'matches') -> "3 matches". */
export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${formatNumber(count, 0)} ${count === 1 ? singular : plural}`;
}

/** Size change as a signed percentage: (1000, 250) -> "-75%". */
export function formatChange(before: number, after: number): string {
  if (!(before > 0) || !Number.isFinite(after)) return '';
  const change = ((after - before) / before) * 100;
  const rounded = Math.abs(change) >= 10 ? Math.round(change) : Math.round(change * 10) / 10;
  if (rounded === 0) return '0%';
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded)}%`;
}

/** 3725.4 -> "1:02:05", 65 -> "1:05". */
export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '–';
  const seconds = Math.floor(totalSeconds % 60);
  const minutes = Math.floor((totalSeconds / 60) % 60);
  const hours = Math.floor(totalSeconds / 3600);
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
