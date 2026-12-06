import { describe, expect, it } from 'vitest';
import {
  EMPTY_KEYBOARD,
  HIGHEST_MIDI,
  KEY_CAPS,
  KEY_OFFSETS,
  MAX_VOICES,
  SHOWN_SEMITONES,
  VOICE_LEVEL,
  capForMidi,
  isBlack,
  keyboardLayout,
  lowestC,
  midiForCode,
  noteFrequency,
  noteName,
  pedal,
  press,
  release,
  releaseAll,
  voiceFor,
  type KeyboardState,
  type Timbre,
} from './logic';
import { fields } from './options';

describe('pitch', () => {
  it('tunes A4 to 440 Hz in equal temperament', () => {
    expect(noteFrequency(69)).toBe(440);
    expect(noteFrequency(60)).toBeCloseTo(261.6256, 4);
    expect(noteFrequency(21)).toBeCloseTo(27.5, 10);
    expect(noteFrequency(108)).toBeCloseTo(4186.009, 3);
    expect(noteFrequency(81)).toBeCloseTo(880, 10);
    expect(noteFrequency(69, 432)).toBe(432);
  });

  it('names notes in scientific pitch notation', () => {
    expect(noteName(60)).toEqual({ pitch: 'C', octave: 4 });
    expect(noteName(61)).toEqual({ pitch: 'C♯', octave: 4 });
    expect(noteName(21)).toEqual({ pitch: 'A', octave: 0 });
    expect(noteName(59)).toEqual({ pitch: 'B', octave: 3 });
    expect(noteName(108)).toEqual({ pitch: 'C', octave: 8 });
  });

  it('knows the black keys', () => {
    expect([60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71].map(isBlack)).toEqual([
      false,
      true,
      false,
      true,
      false,
      false,
      true,
      false,
      true,
      false,
      true,
      false,
    ]);
  });
});

describe('keyboard layout', () => {
  it('shows two octaves and a C: fifteen white keys and ten black', () => {
    const keys = keyboardLayout(48);
    expect(keys).toHaveLength(SHOWN_SEMITONES);
    expect(keys.filter((key) => !key.black)).toHaveLength(15);
    expect(keys.filter((key) => key.black)).toHaveLength(10);
    expect(keys[0]).toEqual({ midi: 48, black: false, whiteIndex: 0 });
    // C♯ sits between the first and second white keys.
    expect(keys[1]).toEqual({ midi: 49, black: true, whiteIndex: 0 });
    expect(keys.at(-1)).toEqual({ midi: 72, black: false, whiteIndex: 14 });
  });

  it('keeps the whole keyboard on a grand piano', () => {
    expect(lowestC(3)).toBe(48);
    expect(lowestC(1)).toBe(24);
    expect(lowestC(6)).toBe(84);
    expect(lowestC(9)).toBe(HIGHEST_MIDI - (SHOWN_SEMITONES - 1));
    expect(lowestC(-5)).toBe(12);
    for (const option of fields.octave.options) {
      expect(lowestC(Number(option.value)) + SHOWN_SEMITONES - 1).toBeLessThanOrEqual(HIGHEST_MIDI);
    }
  });
});

describe('computer keys', () => {
  it('maps the home row to white keys and the row above to black keys', () => {
    expect(midiForCode('KeyA', 48)).toBe(48);
    expect(midiForCode('KeyW', 48)).toBe(49);
    expect(midiForCode('KeyK', 48)).toBe(60);
    expect(midiForCode('Quote', 48)).toBe(65);
    expect(midiForCode('KeyQ', 48)).toBeNull();
    expect(midiForCode('Digit1', 48)).toBeNull();
    for (const offset of Object.values(KEY_OFFSETS)) {
      expect(isBlack(48 + offset)).toBe(
        ['KeyW', 'KeyE', 'KeyT', 'KeyY', 'KeyU', 'KeyO', 'KeyP'].some(
          (code) => KEY_OFFSETS[code] === offset,
        ),
      );
    }
  });

  it('plays nothing outside the piano', () => {
    expect(midiForCode('Quote', 100)).toBeNull();
    expect(midiForCode('KeyA', 12)).toBeNull();
  });

  it('labels each key it plays, and only those', () => {
    expect(capForMidi(48, 48)).toBe('A');
    expect(capForMidi(65, 48)).toBe("'");
    expect(capForMidi(66, 48)).toBeNull();
    expect(Object.keys(KEY_CAPS).sort()).toEqual(Object.keys(KEY_OFFSETS).sort());
  });
});

describe('voices', () => {
  const timbres: Timbre[] = ['piano', 'electric', 'organ', 'synth'];

  it.each(timbres)('%s keeps every partial below Nyquist and sums to the voice level', (timbre) => {
    for (const midi of [21, 60, 96, 108]) {
      const voice = voiceFor(timbre, midi, 44_100);
      expect(voice.partials.length).toBeGreaterThan(0);
      for (const partial of voice.partials) expect(partial.frequency).toBeLessThan(22_050 * 0.9);
      const total = voice.partials.reduce((sum, partial) => sum + partial.gain, 0);
      expect(total).toBeCloseTo(VOICE_LEVEL, 10);
      expect(voice.attack).toBeGreaterThan(0);
      expect(voice.release).toBeGreaterThan(0);
    }
  });

  it('puts the fundamental at the note and stretches piano overtones a little', () => {
    const piano = voiceFor('piano', 69, 48_000);
    expect(piano.partials[0]?.frequency).toBeCloseTo(440 * Math.sqrt(1.0004), 6);
    expect(piano.partials[1]?.frequency ?? 0).toBeGreaterThan(880);
    expect(voiceFor('organ', 69, 48_000).partials.map((partial) => partial.frequency)).toEqual([
      220, 440, 880, 1320, 1760,
    ]);
  });

  it('lets low piano notes ring longer than high ones, and organs hold', () => {
    const low = voiceFor('piano', 36, 48_000).partials[0]?.decay ?? 0;
    const high = voiceFor('piano', 96, 48_000).partials[0]?.decay ?? 0;
    expect(low).toBeGreaterThan(high);
    expect(voiceFor('organ', 60, 48_000).partials.every((partial) => partial.decay === null)).toBe(
      true,
    );
  });

  it('drops the sub-octave of the lowest organ notes under 16 Hz', () => {
    expect(voiceFor('organ', 21, 48_000).partials.every((partial) => partial.frequency >= 16)).toBe(
      true,
    );
  });

  it('has fewer partials at a low sample rate', () => {
    expect(voiceFor('synth', 96, 8_000).partials.length).toBeLessThan(
      voiceFor('synth', 96, 48_000).partials.length,
    );
  });
});

function run(
  state: KeyboardState,
  ...steps: ((state: KeyboardState) => {
    state: KeyboardState;
    changes: { kind: string; midi: number }[];
  })[]
) {
  const changes: string[] = [];
  let current = state;
  for (const step of steps) {
    const result = step(current);
    current = result.state;
    changes.push(...result.changes.map((change) => `${change.kind} ${change.midi}`));
  }
  return { state: current, changes };
}

describe('held and sustained notes', () => {
  it('starts on press and stops on release', () => {
    const result = run(
      EMPTY_KEYBOARD,
      (st) => press(st, 60),
      (st) => release(st, 60),
    );
    expect(result.changes).toEqual(['start 60', 'stop 60']);
    expect(result.state.sounding).toEqual([]);
  });

  it('keeps notes under the pedal until it lifts', () => {
    const result = run(
      EMPTY_KEYBOARD,
      (st) => pedal(st, true),
      (st) => press(st, 60),
      (st) => release(st, 60),
      (st) => press(st, 64),
    );
    expect(result.changes).toEqual(['start 60', 'start 64']);
    expect(result.state.sounding).toEqual([60, 64]);
    const lifted = pedal(result.state, false);
    // 64 is still held, so only 60 stops.
    expect(lifted.changes).toEqual([{ kind: 'stop', midi: 60 }]);
    expect(lifted.state.sounding).toEqual([64]);
  });

  it('strikes a sustained note again', () => {
    const result = run(
      EMPTY_KEYBOARD,
      (st) => pedal(st, true),
      (st) => press(st, 60),
      (st) => release(st, 60),
      (st) => press(st, 60),
    );
    expect(result.changes).toEqual(['start 60', 'stop 60', 'start 60']);
    expect(result.state.sounding).toEqual([60]);
  });

  it('ignores a release without a press and a second pedal down', () => {
    expect(release(EMPTY_KEYBOARD, 60).changes).toEqual([]);
    const down = pedal(EMPTY_KEYBOARD, true).state;
    expect(pedal(down, true).changes).toEqual([]);
    expect(pedal(EMPTY_KEYBOARD, false).changes).toEqual([]);
  });

  it('gives way to new notes past the voice limit, oldest unheld first', () => {
    let state: KeyboardState = pedal(EMPTY_KEYBOARD, true).state;
    state = press(state, 30).state; // held
    for (let midi = 40; midi < 40 + MAX_VOICES - 1; midi += 1) {
      state = release(press(state, midi).state, midi).state;
    }
    expect(state.sounding).toHaveLength(MAX_VOICES);
    const next = press(state, 100);
    expect(next.changes).toEqual([
      { kind: 'stop', midi: 40 },
      { kind: 'start', midi: 100 },
    ]);
    expect(next.state.sounding).toHaveLength(MAX_VOICES);
    expect(next.state.sounding).toContain(30);
  });

  it('stops everything at once', () => {
    const playing = run(
      EMPTY_KEYBOARD,
      (st) => press(st, 60),
      (st) => press(st, 64),
    ).state;
    const all = releaseAll(playing, true);
    expect(all.changes.map((change) => change.midi)).toEqual([60, 64]);
    expect(all.state).toEqual({ down: [], sounding: [], pedal: true });
  });
});
