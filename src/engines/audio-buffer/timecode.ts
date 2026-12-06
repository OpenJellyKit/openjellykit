import { ToolError } from '@/lib/errors';
import { s } from './strings';

/**
 * Reads a typed time: "90", "12.5", "1:30", "1:02:03.25" (seconds, minutes
 * and seconds, or hours, minutes and seconds; a decimal comma is accepted).
 * Returns null for an empty string and throws for anything unreadable, so a
 * tool can treat "left blank" as "from the start" or "to the end".
 */
export function parseTimecode(text: string): number | null {
  const value = text.trim().replace(',', '.');
  if (!value) return null;
  if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(value)) {
    throw new ToolError(s.notATime(text.trim()), { detail: s.timeFormats });
  }
  const parts = value.split(':').map(Number);
  if (parts.length > 1 && parts.slice(1).some((part) => part >= 60)) {
    throw new ToolError(s.notATime(text.trim()), { detail: s.timeUnitsUnder60 });
  }
  return parts.reduce((total, part) => total * 60 + part, 0);
}

/** 83.5 -> "1:23.5", 3723 -> "1:02:03". Rounded to the millisecond. */
export function formatTimecode(totalSeconds: number): string {
  // Round once, up front, so that 59.9996 becomes 1:00 rather than 0:60.
  const millis = Math.round(Math.max(0, totalSeconds) * 1000);
  const hours = Math.floor(millis / 3_600_000);
  const minutes = Math.floor((millis % 3_600_000) / 60_000);
  const seconds = (millis % 60_000) / 1000;
  const pad = (value: number) => (value < 10 ? `0${value}` : String(value));
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}
