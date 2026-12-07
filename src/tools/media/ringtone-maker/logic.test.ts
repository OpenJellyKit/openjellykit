import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { waveformPeaks } from '@/engines/audio-analysis';
import {
  applyOps,
  dbToGain,
  decodeWav,
  encodeWav,
  fade,
  peak,
  type AudioData,
} from '@/engines/audio-buffer';
import { defaultValues } from '@/lib/fields';
import {
  BIG_NUDGE,
  FADE_CURVE,
  LENGTH_CHOICES,
  MIME,
  MIN_LENGTH,
  NUDGE,
  PAGE_NUDGE,
  PEAK_DB,
  PHONE_SECONDS,
  START_LENGTH,
  barLevels,
  clampSelection,
  clockText,
  cutClip,
  describeTrack,
  dragTime,
  endProblem,
  envelopeAt,
  estimateBytes,
  fadeEnvelope,
  fieldTime,
  finishingOps,
  lengthNote,
  lengthOf,
  lengthText,
  matchingLength,
  moveEnd,
  mp3Kbps,
  moveStart,
  normalizeGain,
  nudged,
  outputName,
  readTime,
  rulerTicks,
  selectionPeak,
  slideSelection,
  startProblem,
  startingSelection,
  trackPeaks,
  withLength,
} from './logic';
import { FADE_RANGE, fields } from './options';
import { s } from './strings';

/** A track whose every sample is its own index over the rate: a cut can be checked exactly. */
function ramp(seconds: number, sampleRate = 1000, channels = 1): AudioData {
  const frames = Math.round(seconds * sampleRate);
  return {
    sampleRate,
    channels: Array.from({ length: channels }, (_, channel) =>
      Float32Array.from({ length: frames }, (_, frame) => (frame + channel) / (frames * 2)),
    ),
  };
}

/** A sine at a set level: its peak is known. */
function tone(seconds: number, level: number, sampleRate = 8000): AudioData {
  const frames = Math.round(seconds * sampleRate);
  return {
    sampleRate,
    channels: [
      Float32Array.from(
        { length: frames },
        (_, frame) => level * Math.sin((2 * Math.PI * 440 * frame) / sampleRate),
      ),
    ],
  };
}

describe('the options', () => {
  it('start as the brief asks: half a second in, one out, MP3 at 192 kbps', () => {
    expect(defaultValues(fields)).toEqual({
      fadeIn: 0.5,
      fadeOut: 1,
      normalize: true,
      format: 'mp3',
      bitrate: '192',
      loop: false,
    });
  });

  it('offer fades from 0 to 5 seconds in half-second steps', () => {
    expect(FADE_RANGE).toEqual({ min: 0, max: 5, step: 0.5 });
    expect(fields.fadeIn).toMatchObject({ min: 0, max: 5, step: 0.5 });
    expect(fields.fadeOut).toMatchObject({ min: 0, max: 5, step: 0.5 });
  });

  it('offer three bitrates, and only for MP3', () => {
    expect(fields.bitrate.options.map((option) => option.value)).toEqual(['128', '192', '256']);
    expect(fields.bitrate.when?.({ format: 'mp3' })).toBe(true);
    expect(fields.bitrate.when?.({ format: 'wav' })).toBe(false);
    expect(fields.format.options.map((option) => option.value)).toEqual(['mp3', 'wav']);
  });
});

describe('the selection', () => {
  it('starts as the first 30 seconds, or all of a shorter track', () => {
    expect(startingSelection(200)).toEqual({ start: 0, end: START_LENGTH });
    expect(startingSelection(12.3456)).toEqual({ start: 0, end: 12.346 });
    expect(startingSelection(0.2)).toEqual({ start: 0, end: 0.2 });
  });

  it('is held inside the track, in order, and never shorter than half a second', () => {
    expect(clampSelection({ start: -5, end: 500 }, 60)).toEqual({ start: 0, end: 60 });
    expect(clampSelection({ start: 20, end: 10 }, 60)).toEqual({ start: 20, end: 20.5 });
    expect(clampSelection({ start: 59.9, end: 60 }, 60)).toEqual({ start: 59.5, end: 60 });
    expect(clampSelection({ start: Number.NaN, end: Number.NaN }, 60)).toEqual({
      start: 0,
      end: 60,
    });
    expect(clampSelection({ start: Infinity, end: -Infinity }, 60)).toEqual({ start: 0, end: 60 });
  });

  it('takes a track shorter than half a second whole', () => {
    expect(clampSelection({ start: 0.1, end: 0.15 }, 0.3)).toEqual({ start: 0, end: 0.3 });
    expect(moveStart({ start: 0, end: 0.3 }, 0.2, 0.3)).toEqual({ start: 0, end: 0.3 });
    expect(moveEnd({ start: 0, end: 0.3 }, 0.1, 0.3)).toEqual({ start: 0, end: 0.3 });
  });

  it('moves one edge and leaves the other where it is', () => {
    const selection = { start: 10, end: 40 };
    expect(moveStart(selection, 12.3, 120)).toEqual({ start: 12.3, end: 40 });
    expect(moveStart(selection, -3, 120)).toEqual({ start: 0, end: 40 });
    expect(moveStart(selection, 80, 120)).toEqual({ start: 40 - MIN_LENGTH, end: 40 });
    expect(moveEnd(selection, 55.25, 120)).toEqual({ start: 10, end: 55.25 });
    expect(moveEnd(selection, 500, 120)).toEqual({ start: 10, end: 120 });
    expect(moveEnd(selection, 2, 120)).toEqual({ start: 10, end: 10 + MIN_LENGTH });
    expect(moveStart(selection, Number.NaN, 120)).toEqual(selection);
    expect(moveEnd(selection, Number.NaN, 120)).toEqual(selection);
  });

  it('slides along the track without changing length, stopping at either end', () => {
    const selection = { start: 10, end: 40 };
    expect(slideSelection(selection, 25, 120)).toEqual({ start: 25, end: 55 });
    expect(slideSelection(selection, -8, 120)).toEqual({ start: 0, end: 30 });
    expect(slideSelection(selection, 500, 120)).toEqual({ start: 90, end: 120 });
    expect(lengthOf(slideSelection(selection, 77.7, 120))).toBe(30);
  });

  it('sets a length from the start, stopping at the end of the track', () => {
    expect(LENGTH_CHOICES).toEqual([15, 30, 40]);
    expect(withLength({ start: 5, end: 9 }, 15, 120)).toEqual({ start: 5, end: 20 });
    expect(withLength({ start: 5, end: 9 }, 40, 120)).toEqual({ start: 5, end: 45 });
    // 40 seconds do not fit from 100 in a two-minute track: the end handle stops at the end.
    expect(withLength({ start: 100, end: 110 }, 40, 120)).toEqual({ start: 100, end: 120 });
    // A shorter length than the one selected brings the end handle back.
    expect(withLength({ start: 5, end: 90 }, 15, 120)).toEqual({ start: 5, end: 20 });
  });

  it('knows which one-tap length it matches', () => {
    expect(matchingLength({ start: 3.2, end: 18.2 })).toBe(15);
    expect(matchingLength({ start: 0, end: 30 })).toBe(30);
    expect(matchingLength({ start: 80, end: 120 })).toBe(40);
    expect(matchingLength({ start: 0, end: 30.1 })).toBeNull();
    expect(matchingLength({ start: 100, end: 120 })).toBeNull();
  });

  it('keeps times to the millisecond, so float noise never shows', () => {
    expect(lengthOf({ start: 0.1, end: 0.3 })).toBe(0.2);
    expect(moveEnd({ start: 0.1, end: 5 }, 0.1 + 0.2 + 0.4, 9).end).toBe(0.7);
  });

  it('gets a gentle note only when longer than many phones play', () => {
    expect(PHONE_SECONDS).toBe(40);
    expect(lengthNote({ start: 0, end: 30 })).toBeNull();
    expect(lengthNote({ start: 0, end: 40 })).toBeNull();
    expect(lengthNote({ start: 5, end: 45 })).toBeNull();
    expect(lengthNote({ start: 0, end: 40.1 })).toBe(
      'Many phones play only the first 30 to 40 seconds of a ringtone. A shorter cut is sure to be heard whole.',
    );
  });
});

describe('keys and drags', () => {
  const range = { min: 0, max: 100 };

  it('nudge a handle by a tenth, a second with Shift, five with the page keys', () => {
    expect(NUDGE).toBe(0.1);
    expect(nudged(10, 'ArrowRight', false, range)).toBeCloseTo(10.1, 10);
    expect(nudged(10, 'ArrowUp', false, range)).toBeCloseTo(10.1, 10);
    expect(nudged(10, 'ArrowLeft', false, range)).toBeCloseTo(9.9, 10);
    expect(nudged(10, 'ArrowDown', false, range)).toBeCloseTo(9.9, 10);
    expect(nudged(10, 'ArrowRight', true, range)).toBe(10 + BIG_NUDGE);
    expect(nudged(10, 'ArrowLeft', true, range)).toBe(10 - BIG_NUDGE);
    expect(nudged(10, 'PageUp', false, range)).toBe(10 + PAGE_NUDGE);
    expect(nudged(10, 'PageDown', false, range)).toBe(10 - PAGE_NUDGE);
    expect(nudged(10, 'Home', false, range)).toBe(0);
    expect(nudged(10, 'End', false, range)).toBe(100);
  });

  it('leave every other key alone', () => {
    for (const key of ['Tab', 'Enter', ' ', 'a', 'Escape', '__proto__']) {
      expect(nudged(10, key, false, range)).toBeNull();
    }
  });

  it('a nudge past the other handle stops just short of it', () => {
    const selection = { start: 10, end: 10.6 };
    const next = nudged(selection.start, 'ArrowRight', true, range) ?? 0;
    expect(moveStart(selection, next, 100)).toEqual({ start: 10.1, end: 10.6 });
  });

  it('snap a drag to the tenths the readout shows, hundredths on a very short track', () => {
    expect(dragTime(12.3456, 180)).toBe(12.3);
    expect(dragTime(12.36, 180)).toBe(12.4);
    expect(dragTime(1.2345, 4)).toBe(1.23);
    expect(dragTime(Number.NaN, 180)).toBe(0);
  });
});

describe('times in words', () => {
  it('reads the clock to the tenth, always with its tenth', () => {
    expect(clockText(0)).toBe('0:00.0');
    expect(clockText(7.5)).toBe('0:07.5');
    expect(clockText(62)).toBe('1:02.0');
    expect(clockText(59.96)).toBe('1:00.0');
    expect(clockText(3723.44)).toBe('1:02:03.4');
    expect(clockText(-4)).toBe('0:00.0');
    expect(clockText(Number.NaN)).toBe('0:00.0');
  });

  it('shows a field its time to the tenth, or in full where it was typed finer', () => {
    expect(fieldTime(12.5)).toBe('0:12.5');
    expect(fieldTime(30)).toBe('0:30.0');
    expect(fieldTime(0.1 + 0.2)).toBe('0:00.3');
    expect(fieldTime(12.34)).toBe('0:12.34');
    expect(fieldTime(75.125)).toBe('1:15.125');
  });

  it('reads every time a field shows back as the same time', () => {
    for (const seconds of [0, 0.3, 7.5, 12.34, 59.9, 60, 75.125, 600, 3723.4]) {
      expect(readTime(fieldTime(seconds))).toBeCloseTo(seconds, 9);
    }
  });

  it('says a length in seconds, then minutes and seconds', () => {
    expect(lengthText(0)).toBe('0 s');
    expect(lengthText(12.5)).toBe('12.5 s');
    expect(lengthText(30)).toBe('30 s');
    expect(lengthText(59.96)).toBe('1 min 0 s');
    expect(lengthText(65.25)).toBe('1 min 5.3 s');
    expect(lengthText(1380)).toBe('23 min 0 s');
  });

  it('reads seconds, minutes and seconds, a decimal comma and hours', () => {
    expect(readTime('12.5')).toBe(12.5);
    expect(readTime(' 1:05.5 ')).toBe(65.5);
    expect(readTime('0:07,25')).toBe(7.25);
    expect(readTime('1:02:03')).toBe(3723);
    expect(readTime('90')).toBe(90);
  });

  it('asks for a time when the field is empty', () => {
    expect(() => readTime('')).toThrow('Enter a time.');
    expect(() => readTime('   ')).toThrow(s.timeNeeded);
  });

  it('names what is not a time, without ever running it', () => {
    for (const text of ['abc', '1:75', '-5', '1e3', '1:2:3:4', '٣', '<img src=x>', '__proto__']) {
      expect(() => readTime(text), text).toThrow(/is not a time/);
    }
    expect(() => readTime('9'.repeat(5000) + 'x')).toThrow(/is not a time/);
  });

  it('explains a typed start or end that cannot be used', () => {
    const selection = { start: 10, end: 40 };
    expect(startProblem(12, selection, 120)).toBeNull();
    expect(startProblem(39.5, selection, 120)).toBeNull();
    expect(startProblem(39.9, selection, 120)).toBe('The start must come before the end.');
    expect(startProblem(40, selection, 120)).toBe('The start must come before the end.');
    expect(startProblem(120, selection, 120)).toBe('The track ends at 2:00.0.');
    expect(startProblem(500, selection, 120)).toBe('The track ends at 2:00.0.');
    expect(endProblem(55, selection, 120)).toBeNull();
    expect(endProblem(120, selection, 120)).toBeNull();
    expect(endProblem(120.5, selection, 120)).toBe('The track ends at 2:00.0.');
    expect(endProblem(10, selection, 120)).toBe('The end must come after the start.');
    expect(endProblem(3, selection, 120)).toBe('The end must come after the start.');
    expect(endProblem(10.5, selection, 120)).toBeNull();
  });
});

describe('cutting the clip', () => {
  it('copies exactly the samples between the two times', () => {
    const audio = ramp(10);
    const clip = cutClip(audio, { start: 2, end: 5.5 });
    expect(clip.sampleRate).toBe(1000);
    expect(clip.channels).toHaveLength(1);
    expect(clip.channels[0]).toHaveLength(3500);
    expect(clip.channels[0]?.[0]).toBe(audio.channels[0]?.[2000]);
    expect(clip.channels[0]?.[3499]).toBe(audio.channels[0]?.[5499]);
  });

  it('leaves the track itself untouched', () => {
    const audio = ramp(4, 1000, 2);
    const before = audio.channels.map((channel) => channel.slice());
    const clip = cutClip(audio, { start: 1, end: 3 });
    clip.channels[0]?.fill(9);
    expect(audio.channels).toEqual(before);
  });

  it('keeps mono and stereo as they are and folds surround down to stereo', () => {
    expect(cutClip(ramp(2, 1000, 1), { start: 0, end: 1 }).channels).toHaveLength(1);
    expect(cutClip(ramp(2, 1000, 2), { start: 0, end: 1 }).channels).toHaveLength(2);
    const folded = cutClip(ramp(2, 1000, 6), { start: 0, end: 1 });
    expect(folded.channels).toHaveLength(2);
    expect(folded.channels[0]).toHaveLength(1000);
  });

  it('takes the whole of a track when the selection is all of it', () => {
    const audio = ramp(3.2);
    expect(cutClip(audio, startingSelection(3.2)).channels[0]).toHaveLength(3200);
  });

  it('refuses a selection past the end or with nothing in it, in words', () => {
    expect(() => cutClip(ramp(2), { start: 5, end: 6 })).toThrow(
      'The start time is past the end of the audio.',
    );
    expect(() => cutClip(ramp(2), { start: 1, end: 1 })).toThrow(
      'The end time must be after the start time.',
    );
    expect(() => cutClip(ramp(2), { start: 1, end: 1.0001 })).toThrow(
      'The selection holds no audio. Move the handles apart.',
    );
  });
});

describe('finishing', () => {
  it('normalizes first, then fades, and skips what is switched off', () => {
    expect(finishingOps({ fadeIn: 0.5, fadeOut: 1, normalize: true })).toEqual([
      { op: 'normalize', peakDb: PEAK_DB },
      { op: 'fade', fadeIn: 0.5, fadeOut: 1, curve: FADE_CURVE },
    ]);
    expect(finishingOps({ fadeIn: 0, fadeOut: 2, normalize: false })).toEqual([
      { op: 'fade', fadeIn: 0, fadeOut: 2, curve: 'equal-power' },
    ]);
    expect(finishingOps({ fadeIn: 0, fadeOut: 0, normalize: true })).toEqual([
      { op: 'normalize', peakDb: -1 },
    ]);
    expect(finishingOps({ fadeIn: 0, fadeOut: 0, normalize: false })).toEqual([]);
  });

  it('reads a fade that is not a positive number as no fade', () => {
    for (const bad of [Number.NaN, -1, -Infinity, Infinity]) {
      expect(finishingOps({ fadeIn: bad, fadeOut: bad, normalize: false })).toEqual([]);
    }
  });

  it('puts the loudest peak of a quiet clip on -1 dBFS', () => {
    const quiet = tone(2, 0.1);
    const { audio } = applyOps(
      cutClip(quiet, { start: 0, end: 2 }),
      finishingOps({ fadeIn: 0, fadeOut: 0, normalize: true }),
    );
    expect(peak(audio)).toBeCloseTo(dbToGain(-1), 4);
    expect(peak(audio)).toBeCloseTo(0.8913, 4);
    expect(peak(audio)).toBeLessThan(1);
  });

  it('brings a clip that is too hot down to -1 dBFS, so it cannot clip', () => {
    const hot = tone(1, 1.4);
    const { audio } = applyOps(
      cutClip(hot, { start: 0, end: 1 }),
      finishingOps({ fadeIn: 0, fadeOut: 0, normalize: true }),
    );
    expect(peak(audio)).toBeCloseTo(0.8913, 4);
  });

  it('starts and ends a faded ringtone in exact silence, never louder than its peak', () => {
    const audio = tone(4, 0.3);
    const made = applyOps(
      cutClip(audio, { start: 0.5, end: 3.5 }),
      finishingOps({ fadeIn: 0.5, fadeOut: 1, normalize: true }),
    ).audio;
    const samples = made.channels[0] ?? new Float32Array();
    expect(samples).toHaveLength(24_000);
    // Exactly zero, of either sign: a sample of -0 is silence too.
    expect(Math.abs(samples[0] ?? 1)).toBe(0);
    expect(Math.abs(samples[samples.length - 1] ?? 1)).toBe(0);
    expect(peak(made)).toBeLessThanOrEqual(dbToGain(-1) + 1e-6);
    // The middle, between the fades, is at the normalized level.
    expect(peak({ sampleRate: 8000, channels: [samples.subarray(8000, 12_000)] })).toBeCloseTo(
      0.8913,
      3,
    );
  });

  it('works out the gain normalizing will apply, from the peak of the selection alone', () => {
    expect(normalizeGain(0.5)).toBeCloseTo(dbToGain(-1) / 0.5, 10);
    expect(normalizeGain(dbToGain(-1))).toBeCloseTo(1, 10);
    expect(normalizeGain(0)).toBe(1);
    expect(normalizeGain(Number.NaN)).toBe(1);
    expect(normalizeGain(Infinity)).toBe(1);

    const audio: AudioData = {
      sampleRate: 10,
      channels: [
        Float32Array.from([0.9, 0, 0.1, -0.2, 0.1, 0, 0, 0.95, 0, 0]),
        Float32Array.from([0, 0, 0, 0.1, -0.4, 0, 0, 0, 0, 0]),
      ],
    };
    // From 0.2 s to 0.6 s the loudest sample is -0.4, in the second channel.
    expect(selectionPeak(audio, { start: 0.2, end: 0.6 })).toBeCloseTo(0.4, 6);
    expect(selectionPeak(audio, { start: 0, end: 1 })).toBeCloseTo(0.95, 6);
    expect(selectionPeak(audio, { start: 0.5, end: 0.7 })).toBe(0);
    expect(selectionPeak(audio, { start: 0, end: 99 })).toBeCloseTo(0.95, 6);
  });

  it('gives the preview the gain the saved file gets', () => {
    const audio = tone(3, 0.25);
    const selection = { start: 1, end: 2 };
    const gain = normalizeGain(selectionPeak(audio, selection));
    const saved = applyOps(
      cutClip(audio, selection),
      finishingOps({ fadeIn: 0, fadeOut: 0, normalize: true }),
    ).audio;
    const source = cutClip(audio, selection).channels[0] ?? new Float32Array();
    const made = saved.channels[0] ?? new Float32Array();
    for (const frame of [0, 1, 777, 4000, 7999]) {
      expect((source[frame] ?? 0) * gain).toBeCloseTo(made[frame] ?? 0, 5);
    }
  });

  it('a silent selection is refused by name when it is to be normalized', () => {
    const silence: AudioData = { sampleRate: 1000, channels: [new Float32Array(2000)] };
    expect(() =>
      applyOps(
        cutClip(silence, { start: 0, end: 1 }),
        finishingOps({ fadeIn: 0, fadeOut: 0, normalize: true }),
      ),
    ).toThrow('This audio is completely silent, so there is no peak to normalize to.');
    expect(() =>
      applyOps(
        cutClip(silence, { start: 0, end: 1 }),
        finishingOps({ fadeIn: 1, fadeOut: 1, normalize: false }),
      ),
    ).not.toThrow();
  });
});

describe('the volume curve of the preview', () => {
  it('is absent without fades, and for a clip of no length', () => {
    expect(fadeEnvelope(30, { fadeIn: 0, fadeOut: 0 })).toBeNull();
    expect(fadeEnvelope(0, { fadeIn: 1, fadeOut: 1 })).toBeNull();
    expect(fadeEnvelope(Number.NaN, { fadeIn: 1, fadeOut: 1 })).toBeNull();
  });

  it('rises from silence, holds at full level and falls back to silence', () => {
    const envelope = fadeEnvelope(10, { fadeIn: 1, fadeOut: 2 }) ?? new Float32Array();
    // A hundred points a second, and both ends.
    expect(envelope).toHaveLength(1001);
    expect(envelope[0]).toBe(0);
    expect(envelope[envelope.length - 1]).toBe(0);
    expect(envelope[100]).toBe(1);
    expect(envelope[500]).toBe(1);
    expect(envelope[800]).toBe(1);
    // Half-way through an equal-power fade the level is sin(45°).
    expect(envelope[50]).toBeCloseTo(Math.SQRT1_2, 2);
    expect(envelope[900]).toBeCloseTo(Math.SQRT1_2, 2);
    for (let index = 1; index <= 100; index += 1) {
      expect(envelope[index]).toBeGreaterThanOrEqual(envelope[index - 1] ?? 0);
    }
  });

  it('follows the saved file sample for sample, overlapping fades included', () => {
    for (const [seconds, fadeIn, fadeOut] of [
      [10, 0.5, 1],
      [3, 5, 0],
      [2, 5, 5],
      [0.5, 0.5, 1],
    ] as const) {
      const rate = 8000;
      const frames = Math.round(seconds * rate);
      const saved = fade(
        { sampleRate: rate, channels: [new Float32Array(frames).fill(1)] },
        { fadeIn, fadeOut, curve: FADE_CURVE },
      ).channels[0];
      const envelope = fadeEnvelope(seconds, { fadeIn, fadeOut });
      for (const fraction of [0, 0.01, 0.1, 0.25, 0.5, 0.77, 0.9, 0.99, 1]) {
        const frame = Math.round(fraction * (frames - 1));
        expect(envelopeAt(envelope, fraction), `${seconds}s at ${fraction}`).toBeCloseTo(
          saved?.[frame] ?? 0,
          1,
        );
      }
    }
  });

  it('has at least the two points a browser needs, however short the clip', () => {
    expect(fadeEnvelope(0.001, { fadeIn: 1, fadeOut: 0 })?.length).toBeGreaterThanOrEqual(2);
  });

  it('reads as full volume where there is no envelope', () => {
    expect(envelopeAt(null, 0.5)).toBe(1);
    expect(envelopeAt(new Float32Array(), 0.5)).toBe(1);
    const envelope = Float32Array.from([0, 0.5, 1]);
    expect(envelopeAt(envelope, -3)).toBe(0);
    expect(envelopeAt(envelope, 0.5)).toBe(0.5);
    expect(envelopeAt(envelope, 7)).toBe(1);
  });
});

describe('the file', () => {
  it('is named after its source, with the format it is really in', () => {
    expect(outputName('My Song.flac', 'mp3')).toBe('My Song-ringtone.mp3');
    expect(outputName('My Song.flac', 'wav')).toBe('My Song-ringtone.wav');
    expect(outputName('clip.final.mp4', 'mp3')).toBe('clip.final-ringtone.mp3');
    expect(outputName('sample-chime.wav', 'mp3')).toBe('sample-chime-ringtone.mp3');
    expect(outputName('noextension', 'wav')).toBe('noextension-ringtone.wav');
  });

  it('keeps accents, emoji and other scripts in the name', () => {
    expect(outputName('Für Elise 🎹.m4a', 'mp3')).toBe('Für Elise 🎹-ringtone.mp3');
    expect(outputName('着信音.ogg', 'wav')).toBe('着信音-ringtone.wav');
  });

  it('falls back to a plain name when the source has none', () => {
    expect(outputName('', 'mp3')).toBe('ringtone.mp3');
    expect(outputName('   ', 'wav')).toBe('ringtone.wav');
  });

  it('never claims a format it does not write', () => {
    expect(MIME).toEqual({ mp3: 'audio/mpeg', wav: 'audio/wav' });
    for (const name of ['a.m4r', 'b.m4a', 'c.aac']) {
      expect(outputName(name, 'mp3')).toMatch(/-ringtone\.mp3$/);
      expect(outputName(name, 'wav')).toMatch(/-ringtone\.wav$/);
    }
  });

  it('estimates the size before it is made', () => {
    const facts = { bitrateKbps: 192, sampleRate: 44_100, channels: 2 };
    // 192,000 bits a second for 30 seconds.
    expect(estimateBytes(30, 'mp3', facts)).toBe(720_000);
    expect(estimateBytes(30, 'mp3', { ...facts, bitrateKbps: 128 })).toBe(480_000);
    expect(estimateBytes(30, 'mp3', { ...facts, bitrateKbps: 256 })).toBe(960_000);
    // A low sample rate holds less: MP3 at 8 kHz stops at 64 kbps, whatever was chosen.
    expect(mp3Kbps(44_100, 192)).toBe(192);
    expect(mp3Kbps(48_000, 256)).toBe(256);
    expect(mp3Kbps(22_050, 192)).toBe(160);
    expect(mp3Kbps(8000, 192)).toBe(64);
    expect(estimateBytes(30, 'mp3', { ...facts, sampleRate: 8000 })).toBe(240_000);
    // 16-bit stereo at 44.1 kHz, and the 44-byte header.
    expect(estimateBytes(30, 'wav', facts)).toBe(44 + 30 * 44_100 * 2 * 2);
    expect(estimateBytes(1, 'wav', { ...facts, channels: 1 })).toBe(44 + 44_100 * 2);
    // Surround is folded to stereo before it is written.
    expect(estimateBytes(1, 'wav', { ...facts, channels: 6 })).toBe(44 + 44_100 * 2 * 2);
  });

  it('writes a WAV of exactly the estimated size that reads back as the clip', () => {
    const audio = tone(3, 0.5, 8000);
    const clip = applyOps(
      cutClip(audio, { start: 0.5, end: 2.5 }),
      finishingOps({ fadeIn: 0.5, fadeOut: 1, normalize: true }),
    ).audio;
    const wav = encodeWav(clip.channels, clip.sampleRate, { bitDepth: '16' });
    expect(wav.length).toBe(
      estimateBytes(2, 'wav', { bitrateKbps: 192, sampleRate: 8000, channels: 1 }),
    );
    const back = decodeWav(wav);
    expect(back?.sampleRate).toBe(8000);
    expect(back?.channels[0]).toHaveLength(16_000);
    expect(Math.abs(back?.channels[0]?.[0] ?? 1)).toBe(0);
    expect(peak(back ?? clip)).toBeCloseTo(0.8913, 3);
  });
});

describe('the track line', () => {
  it('says how long the track is, its layout and its rate', () => {
    expect(describeTrack(ramp(45, 44_100 / 100, 2))).toBe('45 s · stereo · 0.4 kHz');
    expect(describeTrack({ sampleRate: 44_100, channels: [new Float32Array(44_100 * 2)] })).toBe(
      '2 s · mono · 44.1 kHz',
    );
    expect(
      describeTrack({
        sampleRate: 48_000,
        channels: Array.from({ length: 6 }, () => new Float32Array(48_000 * 90)),
      }),
    ).toBe('1 min 30 s · 6 channels · 48 kHz');
  });
});

describe('the waveform', () => {
  const noPause = () => Promise.resolve();

  it('matches the engine’s peaks, worked out in stretches', async () => {
    const audio = tone(2, 0.6, 4800);
    const whole = waveformPeaks(audio.channels, 240);
    const parts = await trackPeaks(audio, 240, noPause);
    expect(parts.max).toHaveLength(240);
    expect(Array.from(parts.max)).toEqual(Array.from(whole.max));
    expect(Array.from(parts.min)).toEqual(Array.from(whole.min));
    expect(Array.from(parts.rms)).toEqual(Array.from(whole.rms));
  });

  it('pauses between stretches so a long track never holds the page', async () => {
    let pauses = 0;
    await trackPeaks(tone(1, 0.5), 1600, () => {
      pauses += 1;
      return Promise.resolve();
    });
    expect(pauses).toBe(23);
  });

  it('stops when the track is replaced', async () => {
    const controller = new AbortController();
    let pauses = 0;
    const work = trackPeaks(
      tone(1, 0.5),
      1600,
      () => {
        pauses += 1;
        if (pauses === 3) controller.abort();
        return Promise.resolve();
      },
      controller.signal,
    );
    await expect(work).rejects.toMatchObject({ name: 'AbortError' });
    expect(pauses).toBe(3);
  });

  it('copes with fewer samples than buckets, one bucket and no audio', async () => {
    const tiny: AudioData = { sampleRate: 10, channels: [Float32Array.from([0.5, -0.25])] };
    const peaks = await trackPeaks(tiny, 8, noPause);
    expect(peaks.max).toHaveLength(8);
    expect(Math.max(...peaks.max)).toBe(0.5);
    expect((await trackPeaks(tiny, 1, noPause)).max).toHaveLength(1);
    expect((await trackPeaks(tiny, 0, noPause)).max).toHaveLength(1);
    const empty = await trackPeaks({ sampleRate: 10, channels: [] }, 4, noPause);
    expect(Array.from(empty.max)).toEqual([0, 0, 0, 0]);
  });

  it('draws the loudest moment at full height, however quiet the recording', () => {
    const peaks = waveformPeaks([Float32Array.from([0, 0.01, -0.04, 0.02, 0, 0, 0.01, 0])], 8);
    const levels = barLevels(peaks, 4);
    expect(levels).toHaveLength(4);
    expect(Math.max(...levels)).toBe(1);
    expect(levels[1]).toBe(1);
    expect(levels[0]).toBeCloseTo(0.25, 6);
    expect(levels[2]).toBe(0);
  });

  it('draws silence as nothing rather than dividing by zero', () => {
    const levels = barLevels(waveformPeaks([new Float32Array(100)], 10), 5);
    expect(Array.from(levels)).toEqual([0, 0, 0, 0, 0]);
  });

  it('labels the track at round times, never more than asked for', () => {
    expect(rulerTicks(45, 7)).toEqual([0, 10, 20, 30, 40]);
    expect(rulerTicks(45, 4)).toEqual([0, 15, 30, 45]);
    expect(rulerTicks(200, 7)).toEqual([0, 30, 60, 90, 120, 150, 180]);
    expect(rulerTicks(200, 4)).toEqual([0, 60, 120, 180]);
    expect(rulerTicks(3, 7)).toEqual([0, 1, 2, 3]);
    expect(rulerTicks(1380, 7)).toEqual([0, 300, 600, 900, 1200]);
    expect(rulerTicks(0, 7)).toEqual([]);
    expect(rulerTicks(45, 0)).toEqual([]);
    for (const duration of [0.4, 7, 59, 61, 600, 5000, 90_000]) {
      for (const most of [4, 7]) {
        expect(rulerTicks(duration, most).length).toBeLessThanOrEqual(most);
      }
    }
  });
});

describe('what the page loads, and when', () => {
  const source = (file: string) => readFileSync(path.join(import.meta.dirname, file), 'utf8');
  /** The modules a file brings with it: every import that is not of types alone. */
  const loadedWith = (text: string) =>
    [...text.matchAll(/^import\s+(?!type\b)[^;]*?from\s+'([^']+)';/gms)].map((match) => match[1]);

  it('opens with the way in alone: the trimmer comes with the first track', () => {
    const page = source('Tool.tsx');
    expect(loadedWith(page)).not.toContain('./Editor');
    expect(loadedWith(page)).not.toContain('./Waveform');
    expect(loadedWith(page)).not.toContain('./player');
    expect(loadedWith(page)).not.toContain('@/engines/audio-buffer');
    expect(page).toContain("await import('./Editor')");
  });

  it('makes the sample and loads the MP3 encoder only when each is asked for', () => {
    const editor = source('Editor.tsx');
    expect(loadedWith(editor)).not.toContain('./sample');
    expect(loadedWith(editor)).not.toContain('@/lib/vendor/mp3');
    expect(editor).toContain("await import('./sample')");
    expect(editor).toContain("await import('@/lib/vendor/mp3')");
    for (const file of ['logic.ts', 'player.ts', 'Waveform.tsx', 'sample.ts']) {
      expect(loadedWith(source(file)), file).not.toContain('@/lib/vendor/mp3');
    }
  });

  it('holds nothing but source: the sample is made from maths, not shipped as a file', () => {
    expect(source('sample.ts')).not.toMatch(/base64|data:audio|new URL\(/);
  });
});
