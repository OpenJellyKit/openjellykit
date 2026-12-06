import { describe, expect, it } from 'vitest';
import { detectPitch } from '@/engines/audio-analysis';
import {
  CONFIRM_READINGS,
  HOLD_MS,
  IN_TUNE_CENTS,
  PitchSteadier,
  STALE_MS,
  TUNINGS,
  centsFrom,
  frequencyOf,
  hertzText,
  needlePosition,
  noteLabel,
  readPitch,
  signedCents,
  tuningStrings,
  verdictOf,
  verdictText,
} from './logic';
import { fields } from './options';

const pitch = (frequency: number, confidence = 0.95) => ({ frequency, confidence });

describe('notes and frequencies', () => {
  it('names notes in scientific pitch notation, with sharps or flats', () => {
    expect(noteLabel(69)).toBe('A4');
    expect(noteLabel(60)).toBe('C4');
    expect(noteLabel(40)).toBe('E2');
    expect(noteLabel(28)).toBe('E1');
    expect(noteLabel(61)).toBe('C♯4');
    expect(noteLabel(63, true)).toBe('E♭4');
    expect(noteLabel(0)).toBe('C-1');
  });

  it('gives the equal-tempered frequency of a note for any reference', () => {
    expect(frequencyOf(69)).toBe(440);
    expect(frequencyOf(40)).toBeCloseTo(82.4069, 4);
    expect(frequencyOf(28)).toBeCloseTo(41.2034, 4);
    expect(frequencyOf(64)).toBeCloseTo(329.628, 3);
    expect(frequencyOf(69, 432)).toBe(432);
    expect(frequencyOf(81, 442)).toBe(884);
  });

  it('measures cents both ways', () => {
    expect(centsFrom(880, 440)).toBe(1200);
    expect(centsFrom(440, 880)).toBe(-1200);
    expect(centsFrom(440 * 2 ** (1 / 1200), 440)).toBeCloseTo(1, 10);
  });
});

describe('tunings', () => {
  it('has the open strings players expect', () => {
    const labels = (id: keyof typeof TUNINGS) => tuningStrings(id, 440).map((s) => s.label);
    expect(labels('guitar-standard')).toEqual(['E2', 'A2', 'D3', 'G3', 'B3', 'E4']);
    expect(labels('guitar-half-down')).toEqual(['E♭2', 'A♭2', 'D♭3', 'G♭3', 'B♭3', 'E♭4']);
    expect(labels('guitar-drop-d')).toEqual(['D2', 'A2', 'D3', 'G3', 'B3', 'E4']);
    expect(labels('guitar-dadgad')).toEqual(['D2', 'A2', 'D3', 'G3', 'A3', 'D4']);
    expect(labels('guitar-open-g')).toEqual(['D2', 'G2', 'D3', 'G3', 'B3', 'D4']);
    expect(labels('bass-standard')).toEqual(['E1', 'A1', 'D2', 'G2']);
    expect(labels('bass-drop-d')).toEqual(['D1', 'A1', 'D2', 'G2']);
    expect(labels('ukulele-standard')).toEqual(['G4', 'C4', 'E4', 'A4']);
    expect(labels('ukulele-low-g')).toEqual(['G3', 'C4', 'E4', 'A4']);
  });

  it('numbers strings as players do and follows the reference', () => {
    const guitar = tuningStrings('guitar-standard', 440);
    expect(guitar[0]).toMatchObject({ number: 6, label: 'E2' });
    expect(guitar[5]).toMatchObject({ number: 1, label: 'E4' });
    expect(guitar[5]?.frequency).toBeCloseTo(329.628, 3);
    expect(tuningStrings('guitar-standard', 432)[1]?.frequency).toBeCloseTo(108, 6);
    expect(tuningStrings('chromatic', 440)).toEqual([]);
  });

  it('offers a field value for every tuning', () => {
    const options = fields.tuning.options
      .map((option) => option.value)
      .filter((id) => id !== 'chromatic');
    expect(options.sort()).toEqual(Object.keys(TUNINGS).sort());
  });
});

describe('readPitch', () => {
  it('reads a note in chromatic mode against the nearest semitone', () => {
    const reading = readPitch(445, 'chromatic', 440);
    expect(reading).toMatchObject({
      note: 'A4',
      cents: 20,
      target: { label: 'A4' },
      stringIndex: null,
      verdict: 'sharp',
    });
    expect(readPitch(440, 'chromatic', 440)?.verdict).toBe('in-tune');
    expect(readPitch(436, 'chromatic', 440)).toMatchObject({ cents: -16, verdict: 'flat' });
    expect(readPitch(277.18, 'chromatic', 440)?.note).toBe('C♯4');
  });

  it('marks the nearest string and measures from it, not from the nearest note', () => {
    // F2 is a semitone above the low E: in standard tuning it is the E string, 100 cents sharp.
    const reading = readPitch(87.307, 'guitar-standard', 440);
    expect(reading).toMatchObject({ note: 'F2', stringIndex: 0, target: { label: 'E2' } });
    expect(reading?.cents).toBe(100);
    expect(reading?.verdict).toBe('sharp');
    expect(readPitch(110, 'guitar-standard', 440)).toMatchObject({
      stringIndex: 1,
      cents: 0,
      verdict: 'in-tune',
    });
    expect(readPitch(73.42, 'guitar-drop-d', 440)).toMatchObject({ stringIndex: 0, cents: 0 });
    expect(readPitch(41.2, 'bass-standard', 440)).toMatchObject({ stringIndex: 0, cents: 0 });
    expect(readPitch(392, 'ukulele-standard', 440)).toMatchObject({
      stringIndex: 0,
      target: { label: 'G4' },
    });
    expect(readPitch(196, 'ukulele-low-g', 440)).toMatchObject({ stringIndex: 0, cents: 0 });
  });

  it('names flat tunings with flats', () => {
    expect(readPitch(77.78, 'guitar-half-down', 440)).toMatchObject({
      note: 'E♭2',
      target: { label: 'E♭2' },
      stringIndex: 0,
    });
  });

  it('follows the reference pitch', () => {
    expect(readPitch(432, 'chromatic', 440)).toMatchObject({ note: 'A4', cents: -32 });
    expect(readPitch(432, 'chromatic', 432)).toMatchObject({ note: 'A4', cents: 0 });
    expect(readPitch(442, 'guitar-standard', 442)?.target.label).toBe('E4');
    // 440 Hz against A4 = 446: 1200·log2(440/446) = −23.45 cents.
    expect(readPitch(440, 'chromatic', 446)).toMatchObject({ note: 'A4', cents: -23 });
    // E2 against A4 = 432 is 432 / 2^(29/12) = 80.91 Hz; 82.41 Hz is 31.8 cents sharp of it.
    expect(readPitch(82.41, 'guitar-standard', 432)).toMatchObject({ stringIndex: 0, cents: 32 });
  });

  it('agrees with the number it shows at the in-tune boundary', () => {
    const at = (cents: number) => 440 * 2 ** (cents / 1200);
    expect(readPitch(at(IN_TUNE_CENTS + 0.4), 'chromatic', 440)?.verdict).toBe('in-tune');
    expect(readPitch(at(IN_TUNE_CENTS + 0.6), 'chromatic', 440)?.verdict).toBe('sharp');
    expect(readPitch(at(-IN_TUNE_CENTS - 0.6), 'chromatic', 440)?.verdict).toBe('flat');
    expect(readPitch(at(-0.3), 'chromatic', 440)?.cents).toBe(0);
    expect(Object.is(readPitch(at(-0.3), 'chromatic', 440)?.cents, -0)).toBe(false);
  });

  it('returns null for nothing heard', () => {
    expect(readPitch(0, 'chromatic', 440)).toBeNull();
    expect(readPitch(Number.NaN, 'guitar-standard', 440)).toBeNull();
    expect(readPitch(-3, 'guitar-standard', 440)).toBeNull();
  });

  it('reads a synthesised low E through the detector', () => {
    const rate = 48_000;
    const frame = Float32Array.from({ length: 8192 }, (_, n) => {
      const t = n / rate;
      return (
        [0.4, 1, 0.6, 0.3].reduce(
          (sum, amplitude, k) => sum + amplitude * Math.sin(2 * Math.PI * 82.4 * (k + 1) * t + k),
          0,
        ) / 4
      );
    });
    const detected = detectPitch(frame, rate);
    expect(readPitch(detected?.frequency ?? 0, 'guitar-standard', 440)).toMatchObject({
      stringIndex: 0,
      verdict: 'in-tune',
    });
  });
});

describe('words and figures', () => {
  it('says the direction in words', () => {
    expect(verdictText({ cents: 0, verdict: 'in-tune' })).toBe('In tune');
    expect(verdictText({ cents: -12, verdict: 'flat' })).toBe('Flat by 12 cents: tune up');
    expect(verdictText({ cents: 1, verdict: 'sharp' })).toBe('Sharp by 1 cent: tune down');
    expect(verdictOf(3)).toBe('in-tune');
    expect(verdictOf(-3)).toBe('in-tune');
    expect(verdictOf(4)).toBe('sharp');
    expect(verdictOf(-4)).toBe('flat');
  });

  it('formats hertz and cents', () => {
    expect(hertzText(82.4069)).toBe('82.41');
    expect(hertzText(329.628)).toBe('329.6');
    expect(signedCents(5)).toBe('+5');
    expect(signedCents(-12)).toBe('−12');
    expect(signedCents(0)).toBe('0');
  });

  it('places the needle and keeps it on the scale', () => {
    expect(needlePosition(0)).toBe(0.5);
    expect(needlePosition(-50)).toBe(0);
    expect(needlePosition(25)).toBe(0.75);
    expect(needlePosition(400)).toBe(1);
    expect(needlePosition(-1200)).toBe(0);
  });
});

describe('PitchSteadier', () => {
  it('shows a note once a few readings agree', () => {
    const steadier = new PitchSteadier();
    for (let i = 0; i < CONFIRM_READINGS - 1; i += 1) {
      expect(steadier.push(pitch(110), i * 30)).toBeNull();
    }
    const shown = steadier.push(pitch(110), 90);
    expect(shown?.frequency).toBeCloseTo(110, 6);
    expect(shown?.holding).toBe(false);
  });

  it('smooths jitter so the needle does not flicker', () => {
    const steadier = new PitchSteadier();
    let time = 0;
    for (let i = 0; i < 3; i += 1) steadier.push(pitch(110), (time += 30));
    const shown: number[] = [];
    for (let i = 0; i < 30; i += 1) {
      // Readings wobble by ±4 cents around 110 Hz.
      const wobble = i % 2 === 0 ? 4 : -4;
      const frequency = 110 * 2 ** (wobble / 1200);
      shown.push(centsFrom(steadier.push(pitch(frequency), (time += 30))?.frequency ?? 0, 110));
    }
    for (const cents of shown.slice(5)) expect(Math.abs(cents)).toBeLessThan(2);
  });

  it('follows a peg being turned', () => {
    const steadier = new PitchSteadier();
    let time = 0;
    for (let i = 0; i < 3; i += 1) steadier.push(pitch(100), (time += 30));
    // Up by 150 cents over a second, in readings 30 ms apart.
    let frequency = 100;
    for (let i = 0; i < 34; i += 1) {
      frequency = 100 * 2 ** ((150 * i) / 33 / 1200);
      steadier.push(pitch(frequency), (time += 30));
    }
    for (let i = 0; i < 10; i += 1) steadier.push(pitch(frequency), (time += 30));
    const shown = steadier.push(pitch(frequency), (time += 30));
    expect(Math.abs(centsFrom(shown?.frequency ?? 0, frequency))).toBeLessThan(0.5);
  });

  it('ignores a stray octave and weak readings, but moves to a new string that persists', () => {
    const steadier = new PitchSteadier();
    let time = 0;
    for (let i = 0; i < 3; i += 1) steadier.push(pitch(82.41), (time += 30));
    expect(steadier.push(pitch(164.82), (time += 30))?.frequency).toBeCloseTo(82.41, 2);
    expect(steadier.push(pitch(82.41), (time += 30))?.frequency).toBeCloseTo(82.41, 2);
    expect(steadier.push(pitch(300, 0.5), (time += 30))?.frequency).toBeCloseTo(82.41, 2);
    let shown = null;
    for (let i = 0; i < CONFIRM_READINGS; i += 1) shown = steadier.push(pitch(110), (time += 30));
    expect(shown?.frequency).toBeCloseTo(110, 6);
  });

  it('does not let scattered stray readings confirm a new note', () => {
    const steadier = new PitchSteadier();
    let time = 0;
    for (let i = 0; i < 3; i += 1) steadier.push(pitch(110), (time += 30));
    for (let i = 0; i < 6; i += 1) {
      steadier.push(pitch(220), (time += 30));
      steadier.push(pitch(330), (time += 30));
    }
    // Only agreeing readings confirm a note, so 110 Hz stays on screen, now held.
    expect(steadier.push(null, (time += 30))?.frequency).toBeCloseTo(110, 6);
  });

  it('holds the last reading as the sound fades, then clears it', () => {
    const steadier = new PitchSteadier();
    for (let i = 0; i < 3; i += 1) steadier.push(pitch(196), i * 30);
    expect(steadier.push(null, 60 + STALE_MS / 2)?.holding).toBe(false);
    expect(steadier.push(null, 60 + STALE_MS + 1)?.holding).toBe(true);
    expect(steadier.push(null, 60 + HOLD_MS)?.frequency).toBeCloseTo(196, 6);
    expect(steadier.push(null, 60 + HOLD_MS + 1)).toBeNull();
    // A cleared steadier needs agreement again.
    expect(steadier.push(pitch(196), 5000)).toBeNull();
  });

  it('resets', () => {
    const steadier = new PitchSteadier();
    for (let i = 0; i < 3; i += 1) steadier.push(pitch(440), i * 30);
    steadier.reset();
    expect(steadier.push(null, 100)).toBeNull();
  });
});
