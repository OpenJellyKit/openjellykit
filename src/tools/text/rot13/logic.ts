import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

const UPPER_A = 65;
const LOWER_A = 97;
const DIGIT_0 = 48;
const FIRST_PRINTABLE = 33; // '!'
const PRINTABLE_COUNT = 94; // '!' to '~'

function mod(value: number, by: number): number {
  return ((value % by) + by) % by;
}

/**
 * Rotates the ASCII letters A–Z and a–z by `shift` places, keeping case.
 * Everything else (accented letters, other scripts, emoji) passes through.
 */
export function caesar(text: string, shift: number, digitShift = 0): string {
  const letters = mod(Math.trunc(shift), 26);
  const digits = mod(Math.trunc(digitShift), 10);
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= UPPER_A && code < UPPER_A + 26) {
      out += String.fromCharCode(UPPER_A + ((code - UPPER_A + letters) % 26));
    } else if (code >= LOWER_A && code < LOWER_A + 26) {
      out += String.fromCharCode(LOWER_A + ((code - LOWER_A + letters) % 26));
    } else if (digits !== 0 && code >= DIGIT_0 && code < DIGIT_0 + 10) {
      out += String.fromCharCode(DIGIT_0 + ((code - DIGIT_0 + digits) % 10));
    } else {
      out += text[i];
    }
  }
  return out;
}

/** Rotates every printable ASCII character from ! to ~ by 47 places. Its own inverse. */
export function rot47(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= FIRST_PRINTABLE && code < FIRST_PRINTABLE + PRINTABLE_COUNT) {
      out += String.fromCharCode(
        FIRST_PRINTABLE + ((code - FIRST_PRINTABLE + 47) % PRINTABLE_COUNT),
      );
    } else {
      out += text[i];
    }
  }
  return out;
}

export function transform(input: string, options: Options): string {
  switch (options.cipher) {
    case 'rot47':
      return rot47(input);
    case 'caesar': {
      const shift = options.shift;
      if (!Number.isInteger(shift) || shift < 1 || shift > 25) throw new ToolError(s.badShift);
      return caesar(input, options.direction === 'decode' ? -shift : shift);
    }
    default:
      return caesar(input, 13, options.rotateDigits ? 5 : 0);
  }
}
