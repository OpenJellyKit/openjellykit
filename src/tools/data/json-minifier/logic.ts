import { parseJson, stringifyJson } from '@/engines/json-tree';
import { formatBytes, formatNumber } from '@/lib/format';
import { byteLength } from '@/lib/text';
import { s } from './strings';

export type MinifyResult = {
  output: string;
  bytesBefore: number;
  bytesAfter: number;
  notice: { tone: 'ok' | 'warn'; text: string };
};

/** Percentage saved, to one decimal, never shown as 0 when something was saved. */
export function percentSaved(before: number, after: number): string {
  if (before <= 0 || after >= before) return '0';
  const percent = ((before - after) / before) * 100;
  return percent < 0.1 ? '< 0.1' : formatNumber(percent, 1);
}

export function minifyJson(input: string): MinifyResult {
  const parsed = parseJson(input);
  const output = stringifyJson(parsed.value);
  const bytesBefore = byteLength(input);
  const bytesAfter = byteLength(output);
  const lines = [
    bytesAfter < bytesBefore
      ? s.smaller(
          formatBytes(bytesBefore),
          formatBytes(bytesAfter),
          percentSaved(bytesBefore, bytesAfter),
          formatNumber(bytesBefore - bytesAfter),
        )
      : s.alreadyMinified(formatBytes(bytesAfter)),
  ];
  const first = parsed.firstDuplicate;
  if (first) lines.push(s.duplicates(parsed.duplicateKeys, first.key, first.line, first.column));
  return {
    output,
    bytesBefore,
    bytesAfter,
    notice: { tone: first ? 'warn' : 'ok', text: lines.join(' ') },
  };
}
