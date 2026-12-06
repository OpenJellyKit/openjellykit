import { DAY, MINUTE, SECOND } from '@/engines/timer-clock';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export const PRESET_MINUTES = [1, 3, 5, 10, 15, 25, 30, 60] as const;

/** The countdown length in milliseconds, checked: at least a second, at most a day. */
export function durationFrom(minutes: number, seconds: number): number {
  if (
    !Number.isInteger(minutes) ||
    !Number.isInteger(seconds) ||
    minutes < 0 ||
    seconds < 0 ||
    seconds > 59
  ) {
    throw new ToolError(s.wholeNumbers);
  }
  const ms = minutes * MINUTE + seconds * SECOND;
  if (ms < SECOND) throw new ToolError(s.enterDuration);
  if (ms > DAY) throw new ToolError(s.tooLong);
  return ms;
}
