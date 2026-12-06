import { ToolError } from '@/lib/errors';
import type { Tone } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** International Morse code (ITU-R M.1677-1), plus the common non-ITU codes for ! & ; _ and $. */
const TO_MORSE: ReadonlyMap<string, string> = new Map([
  ['A', '.-'],
  ['B', '-...'],
  ['C', '-.-.'],
  ['D', '-..'],
  ['E', '.'],
  ['F', '..-.'],
  ['G', '--.'],
  ['H', '....'],
  ['I', '..'],
  ['J', '.---'],
  ['K', '-.-'],
  ['L', '.-..'],
  ['M', '--'],
  ['N', '-.'],
  ['O', '---'],
  ['P', '.--.'],
  ['Q', '--.-'],
  ['R', '.-.'],
  ['S', '...'],
  ['T', '-'],
  ['U', '..-'],
  ['V', '...-'],
  ['W', '.--'],
  ['X', '-..-'],
  ['Y', '-.--'],
  ['Z', '--..'],
  ['0', '-----'],
  ['1', '.----'],
  ['2', '..---'],
  ['3', '...--'],
  ['4', '....-'],
  ['5', '.....'],
  ['6', '-....'],
  ['7', '--...'],
  ['8', '---..'],
  ['9', '----.'],
  ['.', '.-.-.-'],
  [',', '--..--'],
  ['?', '..--..'],
  ["'", '.----.'],
  ['!', '-.-.--'],
  ['/', '-..-.'],
  ['(', '-.--.'],
  [')', '-.--.-'],
  ['&', '.-...'],
  [':', '---...'],
  [';', '-.-.-.'],
  ['=', '-...-'],
  ['+', '.-.-.'],
  ['-', '-....-'],
  ['_', '..--.-'],
  ['"', '.-..-.'],
  ['$', '...-..-'],
  ['@', '.--.-.'],
]);

const FROM_MORSE: ReadonlyMap<string, string> = new Map(
  [...TO_MORSE].map(([char, code]) => [code, char]),
);

/** Characters typed or pasted in place of the plain ASCII dot and dash. */
const DOT_LIKE = /[·•∙⋅●]/g;
const DASH_LIKE = /[−–—_]/g;
const NOT_MORSE = /[^.\-/|\s]/u;
const WORD_BREAK = /\s*[/|]\s*|\s{2,}/;

/** What can stand in for a letter that is not recognised. */
export const UNKNOWN = '�';

export type Translation = { output: string; notice?: { tone: Tone; text: string } };

/** Turns text into Morse: a space between letters, " / " between words, lines kept. */
export function encodeMorse(text: string): { output: string; skipped: string[] } {
  const skipped = new Set<string>();
  const lines = text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .split(/\r\n|\r|\n/);
  const output = lines.map((line) =>
    line
      .split(/\s+/u)
      .map((word) => {
        const codes: string[] = [];
        for (const char of word) {
          const code = TO_MORSE.get(char);
          if (code) codes.push(code);
          else skipped.add(char);
        }
        return codes.join(' ');
      })
      .filter((word) => word.length > 0)
      .join(' / '),
  );
  return { output: output.join('\n'), skipped: [...skipped] };
}

/** Rewrites look-alike dots and dashes as ASCII and checks nothing else is there. */
export function normaliseMorse(morse: string): string {
  const plain = morse.replace(DOT_LIKE, '.').replace(DASH_LIKE, '-');
  const bad = NOT_MORSE.exec(plain);
  if (bad) throw new ToolError(s.notMorse(bad[0]));
  return plain;
}

/** Splits Morse into lines of words of letters, each letter a string of dots and dashes. */
function parseMorse(plain: string): string[][][] {
  return plain.split(/\r\n|\r|\n/).map((line) =>
    line
      .trim()
      .split(WORD_BREAK)
      .map((word) => word.split(/\s+/).filter((letter) => letter.length > 0))
      .filter((word) => word.length > 0),
  );
}

export function decodeMorse(
  morse: string,
  letterCase: 'upper' | 'lower' = 'upper',
): { output: string; unknown: string[] } {
  const unknown = new Set<string>();
  const lines = parseMorse(normaliseMorse(morse)).map((words) =>
    words
      .map((letters) =>
        letters
          .map((code) => {
            const char = FROM_MORSE.get(code);
            if (char !== undefined) return char;
            unknown.add(code);
            return UNKNOWN;
          })
          .join(''),
      )
      .join(' '),
  );
  const output = lines.join('\n');
  return { output: letterCase === 'lower' ? output.toLowerCase() : output, unknown: [...unknown] };
}

const LIST_AT_MOST = 12;

function listOf(items: string[]): string {
  const shown = items.slice(0, LIST_AT_MOST).join('  ');
  return items.length > LIST_AT_MOST ? `${shown}  …` : shown;
}

export function translate(input: string, options: Options): Translation {
  if (options.direction === 'decode') {
    const { output, unknown } = decodeMorse(input, options.letterCase);
    return unknown.length > 0
      ? { output, notice: { tone: 'warn', text: s.unknownCodes(listOf(unknown), unknown.length) } }
      : { output };
  }
  const { output, skipped } = encodeMorse(input);
  const shown = skipped.map((char) => (/\s/u.test(char) ? JSON.stringify(char) : char));
  return skipped.length > 0
    ? { output, notice: { tone: 'warn', text: s.skipped(listOf(shown), skipped.length) } }
    : { output };
}

/** The Morse code that the current input and direction would play, or '' if there is none. */
export function playableMorse(input: string, options: Options): string {
  if (options.direction === 'decode') {
    try {
      return normaliseMorse(input);
    } catch {
      return '';
    }
  }
  return encodeMorse(input).output;
}

export type Timing = { symbols: number; units: number };

/**
 * Counts dots and dashes and the length in dot units, using the standard
 * spacing: dash 3, gap inside a letter 1, between letters 3, between words 7.
 */
export function measureMorse(morse: string): Timing {
  let symbols = 0;
  let units = 0;
  forEachTone(morse, (startUnit, lengthUnits) => {
    symbols += 1;
    units = startUnit + lengthUnits;
  });
  return { symbols, units };
}

function forEachTone(morse: string, visit: (startUnit: number, lengthUnits: number) => void) {
  let at = 0;
  let started = false;
  for (const words of parseMorse(morse)) {
    // A line break is heard as a word gap.
    for (const letters of words) {
      for (const [l, letter] of letters.entries()) {
        for (let i = 0; i < letter.length; i++) {
          const symbol = letter[i];
          if (symbol !== '.' && symbol !== '-') continue;
          if (started) at += i > 0 ? 1 : l > 0 ? 3 : 7;
          const length = symbol === '.' ? 1 : 3;
          visit(at, length);
          at += length;
          started = true;
        }
      }
    }
  }
}

/** The most dots and dashes one press of Play will schedule. */
export const MAX_PLAY_SYMBOLS = 20_000;

/** Seconds per dot at a given speed, by the PARIS standard (50 units a word). */
export function unitSeconds(wpm: number): number {
  return 1.2 / wpm;
}

export type ToneEvent = { start: number; duration: number };

/** When each tone starts and how long it lasts, in seconds from the start. */
export function morseTimeline(morse: string, wpm: number): { tones: ToneEvent[]; total: number } {
  const { symbols } = measureMorse(morse);
  if (symbols > MAX_PLAY_SYMBOLS) throw new ToolError(s.tooLongToPlay(MAX_PLAY_SYMBOLS));
  const unit = unitSeconds(wpm);
  const tones: ToneEvent[] = [];
  let total = 0;
  forEachTone(morse, (startUnit, lengthUnits) => {
    tones.push({ start: startUnit * unit, duration: lengthUnits * unit });
    total = (startUnit + lengthUnits) * unit;
  });
  return { tones, total };
}
