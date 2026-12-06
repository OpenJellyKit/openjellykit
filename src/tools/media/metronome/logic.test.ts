import { describe, expect, it } from 'vitest';
import { decodeWav, encodeWav } from '@/engines/audio-buffer';
import {
  CLICK_SECONDS,
  beatSeconds,
  changeSignature,
  changeTempo,
  checkBpm,
  checkTrack,
  clickWave,
  dueClicks,
  parseSignature,
  renderClickTrack,
  startCursor,
  tapTempo,
  trackName,
  trackSeconds,
} from './logic';

const track = {
  bpm: 120,
  signature: '4-4',
  accent: true,
  bars: 2,
  sampleRate: 48000,
  volume: 100,
};

/** Sample indexes where a click starts (silence before, sound after). */
function onsets(samples: Float32Array): number[] {
  const found: number[] = [];
  let quietFor = Infinity;
  for (let i = 0; i < samples.length; i++) {
    if ((samples[i] ?? 0) !== 0) {
      if (quietFor > 100) found.push(i - 1);
      quietFor = 0;
    } else quietFor++;
  }
  return found;
}

function peakAround(samples: Float32Array, start: number): number {
  let peak = 0;
  for (let i = start; i < start + 2000; i++) peak = Math.max(peak, Math.abs(samples[i] ?? 0));
  return peak;
}

describe('parseSignature', () => {
  it('reads beats and note value', () => {
    expect(parseSignature('7-8')).toEqual({ beats: 7, unit: 8, label: '7/8' });
    expect(parseSignature('12-8')).toEqual({ beats: 12, unit: 8, label: '12/8' });
  });

  it.each(['4/4', '0-4', '', '__proto__', 'toString'])('refuses %j', (key) => {
    expect(() => parseSignature(key)).toThrow('Choose one of the listed time signatures.');
  });
});

describe('checkBpm', () => {
  it('accepts 30 to 260 and refuses anything else', () => {
    expect(() => checkBpm(30)).not.toThrow();
    expect(() => checkBpm(260)).not.toThrow();
    for (const bpm of [29.9, 260.1, 0, -120, Number.NaN, Infinity]) {
      expect(() => checkBpm(bpm)).toThrow('Choose a tempo from 30 to 260 BPM.');
    }
  });

  it('gives the beat length', () => {
    expect(beatSeconds(120)).toBe(0.5);
    expect(beatSeconds(30)).toBe(2);
    expect(beatSeconds(60)).toBe(1);
  });
});

describe('dueClicks', () => {
  it('schedules beats from the anchor, accenting beat one of each bar', () => {
    const { clicks, cursor } = dueClicks(startCursor(10), 120, 3, true, 12.6);
    expect(clicks.map((c) => c.time)).toEqual([10, 10.5, 11, 11.5, 12, 12.5]);
    expect(clicks.map((c) => c.beatInBar)).toEqual([0, 1, 2, 0, 1, 2]);
    expect(clicks.map((c) => c.accent)).toEqual([true, false, false, true, false, false]);
    expect(cursor.nextIndex).toBe(6);
  });

  it('continues where it stopped, without repeating or skipping a beat', () => {
    let cursor = startCursor(0);
    const times: number[] = [];
    for (let until = 0.025; until < 20; until += 0.025) {
      const due = dueClicks(cursor, 137, 4, true, until);
      cursor = due.cursor;
      times.push(...due.clicks.map((c) => c.time));
    }
    expect(times).toHaveLength(Math.ceil(20 / beatSeconds(137)));
    times.forEach((time, n) => expect(time).toBeCloseTo((n * 60) / 137, 9));
  });

  it('does not drift over an hour', () => {
    const { clicks } = dueClicks(
      { anchorTime: 0, anchorIndex: 0, nextIndex: 7199, barStart: 0 },
      120,
      4,
      true,
      3600.1,
    );
    expect(clicks.map((c) => c.time)).toEqual([3599.5, 3600]);
  });

  it('does not accent when asked not to, or in 1/4', () => {
    expect(dueClicks(startCursor(0), 60, 4, false, 4).clicks.some((c) => c.accent)).toBe(false);
    expect(dueClicks(startCursor(0), 60, 1, true, 4).clicks.some((c) => c.accent)).toBe(false);
  });

  it('returns nothing when no beat is due yet', () => {
    expect(dueClicks(startCursor(5), 60, 4, true, 5).clicks).toEqual([]);
  });

  it('changes tempo from the next unscheduled beat, keeping its time', () => {
    const first = dueClicks(startCursor(0), 60, 4, true, 2.5);
    expect(first.clicks.map((c) => c.time)).toEqual([0, 1, 2]);
    const retimed = changeTempo(first.cursor, 60);
    const next = dueClicks(retimed, 120, 4, true, 4.6);
    expect(next.clicks.map((c) => c.time)).toEqual([3, 3.5, 4, 4.5]);
    expect(next.clicks.map((c) => c.beatInBar)).toEqual([3, 0, 1, 2]);
  });

  it('starts a new bar when the signature changes', () => {
    const first = dueClicks(startCursor(0), 60, 4, true, 1.5);
    const next = dueClicks(changeSignature(first.cursor), 60, 3, true, 5.5);
    expect(next.clicks.map((c) => c.beatInBar)).toEqual([0, 1, 2, 0]);
    expect(next.clicks[0]?.accent).toBe(true);
  });
});

describe('tapTempo', () => {
  it('needs two taps', () => {
    expect(tapTempo([], 1000)).toEqual({ taps: [1000], bpm: null });
  });

  it('averages the gaps', () => {
    let state = tapTempo([], 0);
    for (const t of [500, 1000, 1500]) state = tapTempo(state.taps, t);
    expect(state.bpm).toBe(120);
    expect(tapTempo([0, 480, 1000], 1490).bpm).toBe(121);
  });

  it('keeps only the last eight taps', () => {
    const slow = [0, 1000, 2000, 3000];
    let state = { taps: slow, bpm: null as number | null };
    let t = 3000;
    for (let i = 0; i < 8; i++) {
      t += 500;
      state = tapTempo(state.taps, t);
    }
    expect(state.taps).toHaveLength(8);
    expect(state.bpm).toBe(120);
  });

  it('starts again after a pause, or if the clock goes backwards', () => {
    expect(tapTempo([0, 500], 2600)).toEqual({ taps: [2600], bpm: null });
    expect(tapTempo([0, 500], 400)).toEqual({ taps: [400], bpm: null });
  });

  it('keeps the result in range', () => {
    expect(tapTempo([0], 100).bpm).toBe(260);
    expect(tapTempo([0], 1990).bpm).toBe(30);
  });
});

describe('clickWave', () => {
  it('is short, starts at zero and stays inside full scale', () => {
    const wave = clickWave(48000, false);
    expect(wave.length).toBe(CLICK_SECONDS * 48000);
    expect(wave[0]).toBe(0);
    expect(Math.max(...wave.map(Math.abs))).toBeLessThanOrEqual(0.6);
    expect(Math.abs(wave.at(-1) ?? 1)).toBeLessThan(0.01);
  });

  it('makes the accent an octave higher and louder', () => {
    const crossings = (wave: Float32Array) => {
      let count = 0;
      for (let i = 1; i < wave.length; i++) {
        if ((wave[i - 1] ?? 0) <= 0 && (wave[i] ?? 0) > 0) count++;
      }
      return count;
    };
    const normal = clickWave(44100, false);
    const strong = clickWave(44100, true);
    expect(crossings(normal)).toBe(40);
    expect(crossings(strong)).toBe(80);
    expect(Math.max(...strong)).toBeGreaterThan(Math.max(...normal));
  });
});

describe('renderClickTrack', () => {
  it('places every click on its exact sample', () => {
    const samples = renderClickTrack(track);
    expect(samples.length).toBe(8 * 24000);
    expect(onsets(samples)).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map((n) => n * 24000));
  });

  it('rounds to the nearest sample at tempos that do not divide the rate', () => {
    const samples = renderClickTrack({ ...track, bpm: 97, bars: 1, sampleRate: 44100 });
    expect(samples.length).toBe(Math.round((4 * 60 * 44100) / 97));
    expect(onsets(samples)).toEqual([0, 27278, 54557, 81835]);
  });

  it('accents the first beat of each bar only when asked', () => {
    const samples = renderClickTrack({ ...track, signature: '3-4' });
    const peaks = onsets(samples).map((start) => peakAround(samples, start));
    expect(peaks.map((p) => p > 0.7)).toEqual([true, false, false, true, false, false]);
    const flat = renderClickTrack({ ...track, signature: '3-4', accent: false });
    expect(onsets(flat).map((start) => peakAround(flat, start) > 0.7)).not.toContain(true);
  });

  it('scales by the volume', () => {
    const quiet = renderClickTrack({ ...track, volume: 50 });
    expect(peakAround(quiet, 0)).toBeCloseTo(peakAround(renderClickTrack(track), 0) / 2, 6);
    expect(onsets(renderClickTrack({ ...track, volume: 0 }))).toEqual([]);
  });

  it('round-trips through a 16-bit WAV of the right length', () => {
    const samples = renderClickTrack({ ...track, bpm: 60, signature: '6-8', bars: 1 });
    const decoded = decodeWav(encodeWav([samples], 48000, { bitDepth: '16' }));
    expect(decoded?.channels[0]?.length).toBe(6 * 48000);
  });

  it('makes the longest track allowed: ten minutes', () => {
    const request = { ...track, bpm: 30, signature: '4-4', bars: 75 };
    expect(trackSeconds(30, 4, 75)).toBe(600);
    expect(renderClickTrack(request).length).toBe(600 * 48000);
  });

  it('refuses a track over ten minutes before allocating it', () => {
    expect(() => checkTrack({ ...track, bpm: 30, bars: 76 })).toThrow(
      'That click track would be longer than 10 minutes. Choose fewer bars or a faster tempo.',
    );
  });

  it('refuses bad bars, tempo, signature or rate', () => {
    for (const bars of [0, 1.5, 1000, Number.NaN]) {
      expect(() => checkTrack({ ...track, bars })).toThrow('Choose from 1 to 999 bars.');
    }
    expect(() => checkTrack({ ...track, bpm: 300 })).toThrow('Choose a tempo from 30 to 260 BPM.');
    expect(() => checkTrack({ ...track, signature: '4-5' })).toThrow(
      'Choose one of the listed time signatures.',
    );
    expect(() => checkTrack({ ...track, sampleRate: 96000 })).toThrow(
      'Choose a sample rate of 44.1 or 48 kHz.',
    );
  });
});

describe('trackName', () => {
  it('names tempo and signature', () => {
    expect(trackName(120, '6-8')).toBe('click-track-120bpm-6-8.wav');
  });
});
