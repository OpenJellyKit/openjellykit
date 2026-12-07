import { describe, expect, it } from 'vitest';
import { durationOf, peak, rms } from '@/engines/audio-buffer';
import { startingSelection } from './logic';
import { SAMPLE_PEAK, SAMPLE_RATE, SAMPLE_SECONDS, makeSample, sampleNotes } from './sample';

describe('the sample tune', () => {
  const sample = makeSample();
  const [left, right] = sample.channels;

  it('is 45 seconds of stereo at 44.1 kHz, made in memory', () => {
    expect(sample.sampleRate).toBe(SAMPLE_RATE);
    expect(sample.sampleRate).toBe(44_100);
    expect(sample.channels).toHaveLength(2);
    expect(left).toHaveLength(44_100 * SAMPLE_SECONDS);
    expect(right).toHaveLength(44_100 * SAMPLE_SECONDS);
    expect(durationOf(sample)).toBe(45);
  });

  it('is longer than the starting selection, so there is something to trim away', () => {
    expect(startingSelection(durationOf(sample))).toEqual({ start: 0, end: 30 });
  });

  it('peaks where it says and never clips', () => {
    expect(peak(sample)).toBeCloseTo(SAMPLE_PEAK, 6);
    expect(peak(sample)).toBeLessThan(1);
    for (const channel of sample.channels) {
      expect(channel.every((value) => Number.isFinite(value))).toBe(true);
    }
  });

  it('starts and ends in exact silence, so nothing clicks', () => {
    // Exactly zero, of either sign: a sample of -0 is silence too.
    for (const channel of [left, right]) {
      expect(Math.abs(channel?.[0] ?? 1)).toBe(0);
      expect(Math.abs(channel?.[channel.length - 1] ?? 1)).toBe(0);
    }
  });

  it('has sound in every five seconds of it, and grows fuller as it goes', () => {
    const level = (from: number, to: number) =>
      rms({
        sampleRate: SAMPLE_RATE,
        channels: sample.channels.map((channel) =>
          channel.subarray(from * SAMPLE_RATE, to * SAMPLE_RATE),
        ),
      });
    for (let from = 0; from < SAMPLE_SECONDS; from += 5) {
      expect(level(from, from + 5), `${from} s`).toBeGreaterThan(0.005);
    }
    expect(level(20, 38)).toBeGreaterThan(level(0, 9));
  });

  it('is a real stereo picture: the two sides differ', () => {
    let different = 0;
    for (let frame = 0; frame < (left?.length ?? 0); frame += 997) {
      if (left?.[frame] !== right?.[frame]) different += 1;
    }
    expect(different).toBeGreaterThan(100);
  });

  it('is the same tune every time', () => {
    const again = makeSample();
    for (const frame of [1, 4410, 123_456, 1_000_000, 1_900_000]) {
      expect(again.channels[0]?.[frame]).toBe(left?.[frame]);
      expect(again.channels[1]?.[frame]).toBe(right?.[frame]);
    }
  });

  it('strikes every note inside the tune, at a pitch a phone speaker carries', () => {
    const notes = sampleNotes();
    expect(notes.length).toBeGreaterThan(100);
    for (const note of notes) {
      expect(note.at).toBeGreaterThanOrEqual(0);
      expect(note.at).toBeLessThan(SAMPLE_SECONDS - 4);
      expect(note.midi).toBeGreaterThanOrEqual(36);
      expect(note.midi).toBeLessThanOrEqual(84);
      expect(Math.abs(note.pan)).toBeLessThanOrEqual(1);
      expect(note.level).toBeGreaterThan(0);
      expect(note.level).toBeLessThanOrEqual(1);
    }
  });
});
