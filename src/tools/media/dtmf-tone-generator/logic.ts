import { dbToGain } from '@/engines/audio-buffer';
import { checkSpec, type SynthSpec, type ToneSpec } from '@/engines/tone-synth';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** The keypad: each key is one row tone (low) plus one column tone (high), in Hz. */
const ROWS = [697, 770, 852, 941] as const;
const COLUMNS = [1209, 1336, 1477, 1633] as const;
const LAYOUT = ['123A', '456B', '789C', '*0#D'] as const;

export const MAX_KEYS = 200;

export type DtmfKey = { key: string; low: number; high: number };
export type DialItem = ({ kind: 'key' } & DtmfKey) | { kind: 'pause' };

const KEYS = new Map<string, DtmfKey>();
LAYOUT.forEach((row, rowIndex) => {
  [...row].forEach((key, columnIndex) => {
    KEYS.set(key, { key, low: ROWS[rowIndex] ?? 0, high: COLUMNS[columnIndex] ?? 0 });
  });
});

/** The low and high tone of a key: "5" is 770 Hz and 1336 Hz. */
export function dtmfKey(key: string): DtmfKey | undefined {
  return KEYS.get(key);
}

// Letters as printed on phone keypads (ITU E.161).
const KEYPAD_LETTERS: Record<string, string> = {};
for (const [digit, letters] of [
  ['2', 'ABC'],
  ['3', 'DEF'],
  ['4', 'GHI'],
  ['5', 'JKL'],
  ['6', 'MNO'],
  ['7', 'PQRS'],
  ['8', 'TUV'],
  ['9', 'WXYZ'],
] as const) {
  for (const letter of letters) KEYPAD_LETTERS[letter] = digit;
}

const SKIPPED = new Set([' ', '-', '.', '(', ')', '+', '/', '\t', '\n', ' ']);

/**
 * Reads what the person typed into keys and pauses. Letters are dialled as on
 * a phone keypad, or as the A to D keys. Anything else is refused with the
 * characters that could not be dialled.
 */
export function parseDialString(text: string, letters: Options['letters']): DialItem[] {
  const items: DialItem[] = [];
  const refused: string[] = [];
  for (const character of text) {
    if (SKIPPED.has(character)) continue;
    if (character === ',') {
      items.push({ kind: 'pause' });
      continue;
    }
    const upper = character.toUpperCase();
    const key = letters === 'keypad' && /^[A-Z]$/.test(upper) ? KEYPAD_LETTERS[upper] : upper;
    const found = key === undefined ? undefined : KEYS.get(key);
    if (found) items.push({ kind: 'key', ...found });
    else if (!refused.includes(character)) refused.push(character);
  }
  if (refused.length > 0) {
    const asked = refused.some((character) => /^[a-z]$/i.test(character));
    throw new ToolError(s.notDialable(refused.join(' ')), {
      detail: letters === 'extended' && asked ? s.notDialableExtended : s.notDialableDetail,
    });
  }
  const keys = items.filter((item) => item.kind === 'key').length;
  if (keys === 0) throw new ToolError(s.nothingToDial);
  if (keys > MAX_KEYS) throw new ToolError(s.tooManyKeys(MAX_KEYS));
  return items;
}

export type DialPlan = { spec: SynthSpec; items: DialItem[]; keys: number; seconds: number };

/**
 * The sound of the sequence: each key's two tones together for the tone
 * length, then the gap; a comma adds the pause. The two tones share the
 * volume equally, so their sum peaks at the level chosen.
 */
export function dialPlan(options: Options, sampleRate = Number(options.sampleRate)): DialPlan {
  const items = parseDialString(options.number, options.letters);
  const tone = options.toneMs / 1000;
  const gap = options.gapMs / 1000;
  const pause = Math.max(0, options.pauseMs) / 1000;
  const gain = dbToGain(Math.min(0, options.volume)) / 2;
  const tones: ToneSpec[] = [];
  let time = 0;
  for (const item of items) {
    if (item.kind === 'pause') {
      time += pause;
      continue;
    }
    for (const frequency of [item.low, item.high]) {
      tones.push({ waveform: 'sine', frequency, gain, start: time, end: time + tone });
    }
    time += tone + gap;
  }
  const seconds = Math.round(time * 1000) / 1000;
  const spec: SynthSpec = { sampleRate, seconds, channels: [{ tones }] };
  checkSpec(spec);
  return { spec, items, keys: tones.length / 2, seconds };
}

/** "dtmf-18005550199.wav"; * and # are spelled out so the name is safe everywhere. */
export function wavName(items: readonly DialItem[]): string {
  const keys = items
    .flatMap((item) => (item.kind === 'key' ? [item.key] : []))
    .join('')
    .replaceAll('*', 'star')
    .replaceAll('#', 'hash')
    .slice(0, 40);
  return code`dtmf-${keys}.wav`;
}

export function dialReadout(plan: DialPlan, options: Options): Readout {
  return {
    summary: { tone: 'ok', text: s.summary(plan.keys, formatNumber(plan.seconds, 2)) },
    sections: [
      {
        kind: 'table',
        title: s.sequence,
        columns: [s.keyColumn, s.lowColumn, s.highColumn],
        rows: plan.items.map((item) =>
          item.kind === 'key'
            ? [item.key, s.hertz(item.low), s.hertz(item.high)]
            : [s.pause, s.pauseOf(formatNumber(options.pauseMs, 0)), ''],
        ),
        numeric: [1, 2],
      },
    ],
  };
}
