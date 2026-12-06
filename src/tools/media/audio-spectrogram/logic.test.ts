import { describe, expect, it } from 'vitest';
import { synthesize } from '@/engines/tone-synth';
import { defaultValues } from '@/lib/fields';
import {
  PLOT,
  analyse,
  colorAt,
  frequencyTicks,
  imageName,
  renderPlot,
  rowFrequency,
  sampleAudio,
  spectrogramReadout,
  timeTicks,
  upperFrequency,
} from './logic';
import { fields, type Options } from './options';

const options = (overrides: Partial<Options> = {}): Options => ({
  ...defaultValues(fields),
  ...overrides,
});

const tone = (frequency: number, seconds = 1, sampleRate = 16_000, channels = 1) =>
  synthesize({
    sampleRate,
    seconds,
    channels: Array.from({ length: channels }, () => ({
      tones: [{ waveform: 'sine' as const, frequency, gain: 0.5 }],
    })),
  });

describe('analyse', () => {
  it('finds a tone’s frequency and names its note', () => {
    const analysis = analyse(tone(440));
    expect(analysis.dominant?.frequency).toBeGreaterThan(439.5);
    expect(analysis.dominant?.frequency).toBeLessThan(440.5);
    expect(analysis.seconds).toBe(1);
    expect(Object.keys(analysis.grids)).toEqual(['512', '1024', '2048', '4096', '8192']);
    expect(analysis.grids['2048']?.columns).toBe(PLOT.width);
    const readout = spectrogramReadout(analysis, options());
    expect(readout.summary?.text).toBe('Strongest frequency 440 Hz (A4)');
  });

  it('mixes channels before measuring, and says so', () => {
    const analysis = analyse(tone(1000, 0.5, 16_000, 2));
    expect(analysis.channels).toBe(2);
    expect(analysis.dominant?.frequency).toBeCloseTo(1000, 0);
    const readout = spectrogramReadout(analysis, options());
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'neutral',
      text: 'All channels are mixed together before measuring.',
    });
  });

  it('reports silence and empty audio without a frequency', () => {
    for (const audio of [
      { sampleRate: 8000, channels: [new Float32Array(8000)] },
      { sampleRate: 8000, channels: [new Float32Array(0)] },
    ]) {
      const analysis = analyse(audio);
      expect(analysis.dominant).toBeNull();
      const readout = spectrogramReadout(analysis, options());
      expect(readout.summary).toEqual({
        tone: 'warn',
        text: 'This audio is silent, so there is no strongest frequency.',
      });
    }
  });

  it('gives the resolution of the window chosen', () => {
    const analysis = analyse(tone(300, 0.25, 8000));
    const readout = spectrogramReadout(analysis, options({ windowSize: '512' }));
    const facts = readout.sections.find((section) => section.kind === 'rows');
    expect(facts?.kind === 'rows' && facts.rows.map((row) => row.value)).toEqual([
      '0:00',
      '8,000 Hz',
      '1',
      '15.63 Hz',
      '0.2 ms',
    ]);
  });
});

describe('frequency mapping', () => {
  it('spans 20 Hz to half the rate on a log scale, and 0 Hz up on a linear one', () => {
    expect(upperFrequency(options(), 44_100)).toBe(22_050);
    expect(upperFrequency(options({ upper: '8000' }), 44_100)).toBe(8000);
    expect(upperFrequency(options({ upper: '20000' }), 16_000)).toBe(8000);
    const top = rowFrequency(0, options(), 48_000);
    const bottom = rowFrequency(PLOT.height - 1, options(), 48_000);
    expect(top).toBeLessThan(24_000);
    expect(top).toBeGreaterThan(23_000);
    expect(bottom).toBeGreaterThan(20);
    expect(bottom).toBeLessThan(21);
    // The middle row of a log scale is the geometric mean of the ends.
    expect(rowFrequency(PLOT.height / 2 - 0.5, options(), 48_000)).toBeCloseTo(
      Math.sqrt(20 * 24_000),
      0,
    );
    expect(rowFrequency(PLOT.height / 2 - 0.5, options({ scale: 'linear' }), 48_000)).toBeCloseTo(
      12_000,
      6,
    );
  });

  it('places gridlines where their frequencies are', () => {
    const linear = frequencyTicks(options({ scale: 'linear', upper: '8000' }), 48_000);
    expect(linear.map((tick) => tick.label)).toEqual(['1k', '2k', '3k', '4k', '5k', '6k', '7k']);
    expect(linear[3]?.position).toBe(PLOT.height / 2);
    const log = frequencyTicks(options(), 48_000);
    expect(log.map((tick) => tick.label)).toEqual([
      '50',
      '100',
      '200',
      '500',
      '1k',
      '2k',
      '5k',
      '10k',
      '20k',
    ]);
    expect(log.every((tick) => tick.position > 0 && tick.position < PLOT.height)).toBe(true);
  });

  it('labels time at round steps', () => {
    expect(timeTicks(3).map((tick) => tick.label)).toEqual([
      '0s',
      '0.5s',
      '1s',
      '1.5s',
      '2s',
      '2.5s',
      '3s',
    ]);
    expect(timeTicks(3)[6]?.position).toBe(PLOT.width);
    expect(
      timeTicks(1200)
        .map((tick) => tick.label)
        .slice(0, 3),
    ).toEqual(['0:00', '2:00', '4:00']);
    expect(timeTicks(0)).toEqual([]);
  });
});

describe('colours and pixels', () => {
  it('runs each map from its quietest to its loudest colour', () => {
    expect(colorAt('gray', 0)).toEqual([0, 0, 0]);
    expect(colorAt('gray', 0.5)).toEqual([128, 128, 128]);
    expect(colorAt('gray', 1)).toEqual([255, 255, 255]);
    expect(colorAt('paper', 0)).toEqual([255, 255, 255]);
    expect(colorAt('ember', 1)).toEqual([255, 244, 176]);
    expect(colorAt('ocean', 2)).toEqual(colorAt('ocean', 1));
    expect(colorAt('ocean', -1)).toEqual([0, 0, 0]);
  });

  it('paints a tone as a bright row at its frequency on a dark ground', () => {
    const analysis = analyse(tone(2000, 1, 16_000));
    const values = options({ scale: 'linear', colorMap: 'gray' });
    const grid = analysis.grids['2048'];
    if (!grid) throw new Error('missing grid');
    const pixels = renderPlot(grid, values, 16_000);
    expect(pixels.length).toBe(PLOT.width * PLOT.height * 4);
    const brightness = (row: number) => pixels[(row * PLOT.width + 600) * 4] ?? 0;
    // 2 kHz of 8 kHz is a quarter of the way up: row 360 of 480.
    const loudestRow = Array.from({ length: PLOT.height }, (_, row) => row).reduce((best, row) =>
      brightness(row) > brightness(best) ? row : best,
    );
    expect(Math.abs(loudestRow - 359.5)).toBeLessThan(2);
    expect(brightness(loudestRow)).toBeGreaterThan(200);
    expect(brightness(100)).toBeLessThan(60);
    expect(pixels[3]).toBe(255);
  });
});

describe('imageName and sampleAudio', () => {
  it('names the picture after the file', () => {
    expect(imageName('Bird song 🐦.m4a')).toBe('Bird song 🐦-spectrogram.png');
    expect(imageName('')).toBe('audio-spectrogram.png');
  });

  it('has a sample whose strongest sound is its sweep', () => {
    const audio = sampleAudio();
    expect(audio.channels[0]?.length).toBe(88_200);
    expect(analyse(audio).dominant).not.toBeNull();
  });
});
