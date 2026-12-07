import { s } from './strings';

/**
 * Offline cracking rate for a salted slow hash (bcrypt, scrypt, Argon2, PBKDF2),
 * matching the standard 10,000 guesses/second assumption.
 */
const OFFLINE_SLOW_HASHES_PER_SECOND = 1e4;

const SECOND = 1;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 31 * DAY;
const YEAR = 12 * MONTH;
const CENTURY = 100 * YEAR;

/**
 * Average offline crack time in human words for a CSPRNG password with `bits`
 * of entropy: half the keyspace (2^(bits - 1)) guesses at 10,000 guesses/second.
 */
export function estimateCrackTime(bits: number): string {
  if (Number.isNaN(bits) || bits <= 0) return s.lessThanASecond;
  if (!Number.isFinite(bits)) return s.centuries;

  const seconds = 2 ** (bits - 1) / OFFLINE_SLOW_HASHES_PER_SECOND;
  if (seconds < SECOND) return s.lessThanASecond;
  if (seconds < MINUTE) return s.seconds(Math.round(seconds / SECOND));
  if (seconds < HOUR) return s.minutes(Math.round(seconds / MINUTE));
  if (seconds < DAY) return s.hours(Math.round(seconds / HOUR));
  if (seconds < MONTH) return s.days(Math.round(seconds / DAY));
  if (seconds < YEAR) return s.months(Math.round(seconds / MONTH));
  if (seconds < CENTURY) return s.years(Math.round(seconds / YEAR));
  return s.centuries;
}
