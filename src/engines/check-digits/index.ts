/**
 * Check-digit arithmetic shared by validators: ISO 7064 MOD 97-10 (IBAN, some
 * VAT numbers), ISO 7064 MOD 11,10 (German and Croatian tax numbers), the Luhn
 * algorithm and weighted digit sums. Pure, synchronous, no dependencies.
 *
 * Every function takes text that the caller has already reduced to the
 * characters the scheme uses; none of them trims or upper-cases for you. Each
 * returns a number or a boolean; deciding what a failure means is the tool's
 * job.
 */

/** The value of one alphanumeric character in MOD 97-10: 0–9, then A = 10 … Z = 35. */
export function alphanumericValue(char: string): number {
  const code = char.charCodeAt(0);
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 65 && code <= 90) return code - 55;
  return -1;
}

/**
 * The remainder of the number spelled by `text` modulo 97, where letters stand
 * for two digits (A = 10 … Z = 35). Worked digit by digit, so length is not
 * limited by floating point. Returns -1 when `text` holds anything other than
 * 0–9 and A–Z, or is empty.
 */
export function mod97(text: string): number {
  if (text.length === 0) return -1;
  let remainder = 0;
  for (const char of text) {
    const value = alphanumericValue(char);
    if (value < 0) return -1;
    remainder = value < 10 ? (remainder * 10 + value) % 97 : (remainder * 100 + value) % 97;
  }
  return remainder;
}

/** The two check digits ISO 7064 MOD 97-10 appends to `text` (as in an IBAN), or -1. */
export function mod97CheckDigits(text: string): number {
  const remainder = mod97(`${text}00`);
  return remainder < 0 ? -1 : 98 - remainder;
}

function digitsOf(text: string): number[] | null {
  if (text.length === 0) return null;
  const digits: number[] = [];
  for (const char of text) {
    const code = char.charCodeAt(0);
    if (code < 48 || code > 57) return null;
    digits.push(code - 48);
  }
  return digits;
}

/**
 * The check digit ISO 7064 MOD 11,10 gives the digits in `body`, or -1 when
 * `body` is not all digits.
 */
export function mod11_10CheckDigit(body: string): number {
  const digits = digitsOf(body);
  if (!digits) return -1;
  let product = 10;
  for (const digit of digits) {
    let sum = (digit + product) % 10;
    if (sum === 0) sum = 10;
    product = (2 * sum) % 11;
  }
  return (11 - product) % 10;
}

/** Whether the last digit of `text` is the ISO 7064 MOD 11,10 check digit of the rest. */
export function mod11_10Valid(text: string): boolean {
  if (text.length < 2) return false;
  const check = mod11_10CheckDigit(text.slice(0, -1));
  return check >= 0 && check === Number(text.slice(-1));
}

/** Whether `text` (digits only, check digit last) passes the Luhn algorithm. */
export function luhnValid(text: string): boolean {
  const digits = digitsOf(text);
  if (!digits || digits.length < 2) return false;
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = digits[digits.length - 1 - index] ?? 0;
    if (index % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

/**
 * The sum of each digit of `text` times the weight at the same position.
 * Returns -1 when `text` is not all digits or is shorter than `weights`.
 * Extra digits beyond the weights are ignored.
 */
export function weightedSum(text: string, weights: readonly number[]): number {
  const digits = digitsOf(text);
  if (!digits || digits.length < weights.length) return -1;
  let sum = 0;
  weights.forEach((weight, index) => {
    sum += (digits[index] ?? 0) * weight;
  });
  return sum;
}
