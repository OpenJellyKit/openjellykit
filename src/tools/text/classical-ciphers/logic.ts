import { ToolError } from '@/lib/errors';
import type { Tone } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export type Translation = { output: string; notice?: { tone: Tone; text: string } };

const UPPER_A = 65;
const LOWER_A = 97;

/** Positive remainder, so shifting backwards wraps from A to Z. */
const mod = (n: number, m: number) => ((n % m) + m) % m;

/**
 * Applies `map` (0 to 25 in, 0 to 25 out) to each letter A to Z, keeping its
 * case. Everything else passes through. `map` also gets the count of letters
 * seen so far, which is what a running key such as Vigenère's needs.
 */
function mapLetters(text: string, map: (letter: number, index: number) => number): string {
  let index = 0;
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= UPPER_A && code < UPPER_A + 26) {
      out += String.fromCharCode(UPPER_A + map(code - UPPER_A, index));
      index += 1;
    } else if (code >= LOWER_A && code < LOWER_A + 26) {
      out += String.fromCharCode(LOWER_A + map(code - LOWER_A, index));
      index += 1;
    } else {
      out += text.charAt(i);
    }
  }
  return out;
}

export function caesar(text: string, shift: number): string {
  const k = mod(Math.trunc(shift), 26);
  return mapLetters(text, (x) => (x + k) % 26);
}

export function atbash(text: string): string {
  return mapLetters(text, (x) => 25 - x);
}

/** The keyword's letters as shifts (A = 0). */
export function keyShifts(key: string): number[] {
  const shifts: number[] = [];
  for (const char of key.toUpperCase()) {
    const code = char.charCodeAt(0);
    if (char.length === 1 && code >= UPPER_A && code < UPPER_A + 26) shifts.push(code - UPPER_A);
  }
  if (shifts.length === 0) throw new ToolError(s.noKeyLetters);
  return shifts;
}

/** Vigenère: the key advances one letter for each letter of the text, skipping everything else. */
export function vigenere(text: string, key: string, decode: boolean): string {
  const shifts = keyShifts(key);
  const sign = decode ? -1 : 1;
  return mapLetters(text, (x, i) => mod(x + sign * (shifts[i % shifts.length] ?? 0), 26));
}

/** The multiplicative inverse of a modulo 26, or null when there is none. */
export function inverse26(a: number): number | null {
  for (let x = 1; x < 26; x += 1) if (mod(a * x, 26) === 1) return x;
  return null;
}

/** Affine: E(x) = (a·x + b) mod 26, D(y) = a⁻¹·(y − b) mod 26. */
export function affine(text: string, a: number, b: number, decode: boolean): string {
  const inv = inverse26(a);
  // The option offers only multipliers with an inverse; any other would lose letters.
  if (inv === null) throw new ToolError(s.noInverse);
  return decode
    ? mapLetters(text, (y) => mod(inv * (y - b), 26))
    : mapLetters(text, (x) => mod(a * x + b, 26));
}

/** The rail each position falls on as the zigzag runs down and up. */
function railOf(position: number, rails: number): number {
  const cycle = 2 * (rails - 1);
  const step = position % cycle;
  return step < rails ? step : cycle - step;
}

/**
 * Rail fence (zigzag) transposition over every character, spaces and
 * punctuation included, counted by code point so emoji are not split.
 */
export function railFence(text: string, rails: number, decode: boolean): string {
  const chars = Array.from(text);
  const n = chars.length;
  if (rails < 2 || rails >= n) return text;
  // Positions in the order they are read off: rail by rail, left to right.
  const order: number[] = [];
  const byRail: number[][] = Array.from({ length: rails }, () => []);
  for (let p = 0; p < n; p += 1) byRail[railOf(p, rails)]?.push(p);
  for (const rail of byRail) for (const p of rail) order.push(p);
  const out: string[] = new Array<string>(n);
  order.forEach((position, i) => {
    if (decode) out[position] = chars[i] ?? '';
    else out[i] = chars[position] ?? '';
  });
  return out.join('');
}

/** Relative letter frequencies of English text, A to Z, in per cent. */
const ENGLISH = [
  8.2, 1.5, 2.8, 4.3, 12.7, 2.2, 2.0, 6.1, 7.0, 0.15, 0.77, 4.0, 2.4, 6.7, 7.5, 1.9, 0.095, 6.0,
  6.3, 9.1, 2.8, 0.98, 2.4, 0.15, 2.0, 0.074,
];

/** Letter counts A to Z, ignoring case. */
function letterCounts(text: string): { counts: number[]; total: number } {
  const counts = new Array<number>(26).fill(0);
  let total = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i) | 0x20;
    if (code >= LOWER_A && code < LOWER_A + 26) {
      counts[code - LOWER_A] = (counts[code - LOWER_A] ?? 0) + 1;
      total += 1;
    }
  }
  return { counts, total };
}

/**
 * Chi-squared distance between the letters of `text` shifted back by `shift`
 * and English. Lower is more English-like.
 */
function chiSquared(counts: readonly number[], total: number, shift: number): number {
  let score = 0;
  for (let plain = 0; plain < 26; plain += 1) {
    const observed = counts[(plain + shift) % 26] ?? 0;
    const expected = ((ENGLISH[plain] ?? 0) / 100) * total;
    score += (observed - expected) ** 2 / expected;
  }
  return score;
}

/** The 25 non-trivial Caesar shifts, the likeliest English first (ties by shift). */
export function rankShifts(text: string): { shifts: number[]; scored: boolean } {
  const { counts, total } = letterCounts(text);
  const shifts = Array.from({ length: 25 }, (_, i) => i + 1);
  if (total === 0) return { shifts, scored: false };
  const scores = new Map(shifts.map((shift) => [shift, chiSquared(counts, total, shift)]));
  shifts.sort((x, y) => (scores.get(x) ?? 0) - (scores.get(y) ?? 0) || x - y);
  return { shifts, scored: true };
}

const PREVIEW_CHARS = 200;

function preview(text: string): string {
  const flat = text.replace(/\s+/gu, ' ').trim();
  const points = Array.from(flat);
  return points.length > PREVIEW_CHARS ? points.slice(0, PREVIEW_CHARS).join('') + '…' : flat;
}

/**
 * Brute force: each shift that decodes the text, with a preview of the
 * result. The shift is the one that was used to encode, so decoding with it
 * gives the plain text.
 */
export function bruteForce(text: string): Translation {
  const { shifts, scored } = rankShifts(text);
  const head = Array.from(text.slice(0, PREVIEW_CHARS * 8))
    .slice(0, PREVIEW_CHARS * 4)
    .join('');
  const output = shifts
    .map((shift) => s.candidate(shift, preview(caesar(head, -shift))))
    .join('\n');
  const best = shifts[0] ?? 1;
  return {
    output,
    notice: scored
      ? { tone: 'info', text: s.bestShift(best) }
      : { tone: 'warn', text: s.noLetters },
  };
}

/** A letter that the letter ciphers leave alone: anything but A to Z. */
const OTHER_LETTER = /(?![A-Za-z])\p{L}/u;

/** The tool's transformation. */
export function transform(input: string, options: Options): Translation {
  const decode = options.direction === 'decode';
  let output: string;
  switch (options.cipher) {
    case 'caesar':
      if (decode && options.bruteForce) return bruteForce(input);
      output = caesar(input, decode ? -options.shift : options.shift);
      break;
    case 'vigenere':
      output = vigenere(input, options.key, decode);
      break;
    case 'atbash':
      output = atbash(input);
      break;
    case 'affine':
      // A number field can hold a typed fraction; the ciphers need whole numbers.
      output = affine(input, Number(options.a), Math.trunc(options.b), decode);
      break;
    case 'railfence':
      return { output: railFence(input, Math.trunc(options.rails), decode) };
  }
  return OTHER_LETTER.test(input)
    ? { output, notice: { tone: 'info', text: s.lettersOnly } }
    : { output };
}
