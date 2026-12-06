import { describe, expect, it } from 'vitest';
import { averageSpectrum } from '@/engines/audio-analysis';
import { synthesize } from '@/engines/tone-synth';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import { dialPlan, dialReadout, dtmfKey, parseDialString, wavName } from './logic';
import { fields, type Options } from './options';

const options = (overrides: Partial<Options> = {}): Options => ({
  ...defaultValues(fields),
  ...overrides,
});

const keysOf = (text: string, letters: Options['letters'] = 'keypad') =>
  parseDialString(text, letters)
    .map((item) => (item.kind === 'key' ? item.key : ','))
    .join('');

describe('dtmfKey', () => {
  it('has the standard keypad frequencies', () => {
    expect(dtmfKey('1')).toEqual({ key: '1', low: 697, high: 1209 });
    expect(dtmfKey('5')).toEqual({ key: '5', low: 770, high: 1336 });
    expect(dtmfKey('9')).toEqual({ key: '9', low: 852, high: 1477 });
    expect(dtmfKey('0')).toEqual({ key: '0', low: 941, high: 1336 });
    expect(dtmfKey('*')).toEqual({ key: '*', low: 941, high: 1209 });
    expect(dtmfKey('#')).toEqual({ key: '#', low: 941, high: 1477 });
    expect(dtmfKey('A')).toEqual({ key: 'A', low: 697, high: 1633 });
    expect(dtmfKey('D')).toEqual({ key: 'D', low: 941, high: 1633 });
    expect(dtmfKey('E')).toBeUndefined();
  });
});

describe('parseDialString', () => {
  it('skips grouping characters and turns commas into pauses', () => {
    expect(keysOf('+1 (800) 555-0199')).toBe('18005550199');
    expect(keysOf('12,,3#')).toBe('12,,3#');
    expect(keysOf('1.2/3 4')).toBe('1234');
  });

  it('dials letters as on a phone keypad, or as the A to D keys', () => {
    expect(keysOf('1-800-FLOWERS')).toBe('18003569377');
    expect(keysOf('pqrs wxyz')).toBe('77779999');
    expect(keysOf('*ABCD#', 'extended')).toBe('*ABCD#');
    expect(keysOf('abcd', 'extended')).toBe('ABCD');
  });

  it('refuses what cannot be dialled, naming each character once', () => {
    expect(() => parseDialString('12x4x', 'extended')).toThrow(
      'These characters cannot be dialled: x',
    );
    try {
      parseDialString('12x', 'extended');
    } catch (error) {
      expect((error as ToolError).detail).toContain('Choose “As on a phone keypad”');
    }
    expect(() => parseDialString('5 € 😀 ٣', 'keypad')).toThrow(
      'These characters cannot be dialled: € 😀 ٣',
    );
    expect(() => parseDialString('é', 'keypad')).toThrow(ToolError);
  });

  it('needs at least one key, and at most 200', () => {
    for (const empty of ['', '   ', '- ( ) ,,']) {
      expect(() => parseDialString(empty, 'keypad')).toThrow(
        'Type a number to dial: digits, * or #.',
      );
    }
    expect(parseDialString('1'.repeat(200), 'keypad')).toHaveLength(200);
    expect(() => parseDialString('1'.repeat(201), 'keypad')).toThrow(
      'This tool dials at most 200 keys at a time.',
    );
  });
});

describe('dialPlan', () => {
  it('times each key, gap and pause', () => {
    const plan = dialPlan(options({ number: '1,2', toneMs: 100, gapMs: 50, pauseMs: 500 }));
    expect(plan.keys).toBe(2);
    expect(plan.seconds).toBe(0.8);
    const tones = plan.spec.channels[0]?.tones ?? [];
    expect(tones.map((tone) => [tone.frequency, tone.start, tone.end])).toEqual([
      [697, 0, 0.1],
      [1209, 0, 0.1],
      [697, 0.65, 0.75],
      [1336, 0.65, 0.75],
    ]);
  });

  it('splits the volume between the two tones of a key', () => {
    const plan = dialPlan(options({ number: '5', volume: -6, sampleRate: '8000' }));
    const peak = 10 ** (-6 / 20);
    expect(plan.spec.channels[0]?.tones.every((tone) => tone.gain === peak / 2)).toBe(true);
    const data = synthesize(plan.spec).channels[0] ?? new Float32Array();
    const loudest = data.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
    expect(loudest).toBeLessThanOrEqual(peak + 1e-6);
    expect(loudest).toBeGreaterThan(peak * 0.95);
  });

  it('sounds the two frequencies of the key and nothing else of note', () => {
    const plan = dialPlan(options({ number: '9', toneMs: 1000, gapMs: 40, sampleRate: '8000' }));
    const data = synthesize(plan.spec).channels[0] ?? new Float32Array();
    const { db, binHz } = averageSpectrum(data, 8000, { windowSize: 4096 });
    const levelAt = (frequency: number) => db[Math.round(frequency / binHz)] ?? -200;
    expect(levelAt(852)).toBeGreaterThan(-20);
    expect(levelAt(1477)).toBeGreaterThan(-20);
    expect(levelAt(697)).toBeLessThan(-60);
    expect(levelAt(1336)).toBeLessThan(-60);
  });

  it('uses another rate when asked, and refuses a sequence over ten minutes', () => {
    expect(dialPlan(options(), 44_100).spec.sampleRate).toBe(44_100);
    expect(() => dialPlan(options({ number: '1'.repeat(200), toneMs: 2000, gapMs: 2000 }))).toThrow(
      'The length must be more than 0 seconds and at most 10 minutes.',
    );
  });
});

describe('wavName and dialReadout', () => {
  it('names the file after the keys, spelling out * and #', () => {
    expect(wavName(dialPlan(options()).items)).toBe('dtmf-18005550199.wav');
    expect(wavName(parseDialString('*21#', 'keypad'))).toBe('dtmf-star21hash.wav');
    expect(wavName(parseDialString('1'.repeat(60), 'keypad'))).toBe(`dtmf-${'1'.repeat(40)}.wav`);
  });

  it('lists every key and pause with its tones', () => {
    const plan = dialPlan(options({ number: '0,#', pauseMs: 1500 }));
    const readout = dialReadout(plan, options({ pauseMs: 1500 }));
    expect(readout.summary?.text).toBe('2 keys, 1.9 seconds');
    expect(readout.sections[0]).toMatchObject({
      kind: 'table',
      rows: [
        ['0', '941 Hz', '1336 Hz'],
        ['Pause', '1,500 ms', ''],
        ['#', '941 Hz', '1477 Hz'],
      ],
    });
    expect(dialReadout(dialPlan(options({ number: '7' })), options()).summary?.text).toBe(
      '1 key, 0.2 seconds',
    );
  });
});

describe('hostile input', () => {
  it('refuses emoji and other scripts as whole characters, and empty or cleared fields', () => {
    expect(() => parseDialString('12😀3٣', 'keypad')).toThrow('😀 ٣');
    expect(() => parseDialString('', 'keypad')).toThrow(ToolError);
    expect(() => parseDialString(' - , ,', 'keypad')).toThrow(ToolError);
    expect(() => dialPlan(options({ toneMs: Number.NaN }))).toThrow(ToolError);
  });

  it('dials the longest sequence the field allows within the length limit', () => {
    const plan = dialPlan(options({ number: '0'.repeat(200), toneMs: 40, gapMs: 40 }));
    expect(plan.keys).toBe(200);
    expect(plan.seconds).toBeCloseTo(16, 6);
  });
});
