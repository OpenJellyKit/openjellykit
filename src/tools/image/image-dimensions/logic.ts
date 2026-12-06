import { FORMAT_LABEL, type ImageFormat } from '@/engines/image-canvas';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { s } from './strings';

export type Measurement = {
  name: string;
  bytes: number;
  format: ImageFormat | null;
  animated: boolean;
  /** Upright size from decoding, or the header size when the browser cannot decode the file. */
  width?: number;
  height?: number;
  /** False when the size comes from the header only (before EXIF rotation). */
  upright: boolean;
  /** Why the file could not be measured. */
  error?: string;
};

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) [x, y] = [y, x % y];
  return x;
}

/** "16:9" when the reduced terms are small, otherwise against one: "1.78:1", or "1:1.78" if tall. */
export function aspectRatio(width: number, height: number): string {
  if (!(width > 0 && height > 0)) return '';
  const divisor = gcd(width, height);
  const w = width / divisor;
  const h = height / divisor;
  if (w <= 50 && h <= 50) return `${w}:${h}`;
  if (width >= height) return `${formatNumber(width / height, 2)}:1`;
  return `1:${formatNumber(height / width, 2)}`;
}

/** Megapixels to one decimal place, or two below one megapixel. */
export function megapixels(width: number, height: number): string {
  const value = (width * height) / 1e6;
  return formatNumber(value, value < 1 ? 2 : 1);
}

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function sized(m: Measurement): m is Measurement & { width: number; height: number } {
  return m.width !== undefined && m.height !== undefined;
}

export function buildReadout(measurements: readonly Measurement[], total: number): Readout {
  const done = measurements.filter(sized);
  const columns = [s.file, s.type, s.width, s.height, s.aspect, s.megapixels, s.fileSize];
  const rows = measurements.map((m) => {
    const type = m.format ? FORMAT_LABEL[m.format] : s.unknownType;
    if (!sized(m)) return [m.name, type, s.notMeasured, '', '', '', formatBytes(m.bytes)];
    return [
      m.name,
      type,
      s.px(m.width),
      s.px(m.height),
      aspectRatio(m.width, m.height),
      megapixels(m.width, m.height),
      formatBytes(m.bytes),
    ];
  });
  const csv = [
    columns,
    ...measurements.map((m) => [
      m.name,
      m.format ? FORMAT_LABEL[m.format] : '',
      sized(m) ? String(m.width) : '',
      sized(m) ? String(m.height) : '',
      sized(m) ? aspectRatio(m.width, m.height) : '',
      sized(m) ? megapixels(m.width, m.height) : '',
      String(m.bytes),
    ]),
  ]
    .map((row) => row.map(csvCell).join(','))
    .join('\n');

  const sections: ReadoutSection[] = [
    { kind: 'table', title: s.table, columns, rows, numeric: [2, 3, 5, 6] },
  ];
  const animated = measurements.filter((m) => m.animated).map((m) => m.name);
  if (animated.length > 0) {
    sections.push({ kind: 'note', tone: 'info', text: s.animatedNote(animated.join(', ')) });
  }
  const stored = measurements.filter((m) => sized(m) && !m.upright).map((m) => m.name);
  if (stored.length > 0) {
    sections.push({ kind: 'note', tone: 'warn', text: s.storedNote(stored.join(', ')) });
  }
  for (const m of measurements) {
    if (m.error)
      sections.push({ kind: 'note', tone: 'danger', text: s.failedNote(m.name, m.error) });
  }
  sections.push({ kind: 'code', title: s.csv, text: csv });

  const complete = measurements.length === total;
  return {
    summary: {
      tone: done.length === measurements.length ? 'ok' : 'warn',
      text: complete ? s.measured(done.length) : s.measuredSome(measurements.length, total),
    },
    sections,
  };
}
