import { describe, expect, it } from 'vitest';
import { decodeWav, render, type AudioData } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import { planExtraction } from './logic';
import type { Options } from './options';

const options = (overrides: Partial<Options> = {}): Options => ({
  start: '0:00',
  end: '',
  fadeIn: 0,
  fadeOut: 0,
  channels: 'keep',
  format: 'wav',
  bitrate: '192',
  ...overrides,
});

/** Ten seconds of stereo at 8 kHz: left a steady 0.5, right a steady -0.25. */
const soundtrack = (): AudioData => ({
  sampleRate: 8000,
  channels: [new Float32Array(80_000).fill(0.5), new Float32Array(80_000).fill(-0.25)],
});

const run = (plan: ReturnType<typeof planExtraction>) => {
  if (plan.kind !== 'wav') throw new Error('expected a WAV plan');
  const { wav } = render(soundtrack(), plan.ops, plan.output);
  const decoded = decodeWav(wav);
  if (!decoded) throw new Error('not a WAV');
  return decoded;
};

describe('planExtraction', () => {
  it('copies the whole soundtrack by default, named after the video', () => {
    const plan = planExtraction('Holiday clip.mp4', options());
    expect(plan.kind).toBe('wav');
    if (plan.kind !== 'wav') throw new Error('expected wav');
    expect(plan.ops).toEqual([]);
    expect(plan.output).toEqual({ bitDepth: '16' });
    expect(plan.name).toBe('Holiday clip.wav');
    const audio = run(plan);
    expect(audio.channels.length).toBe(2);
    expect(audio.channels[0]?.length).toBe(80_000);
    expect(audio.channels[1]?.[500]).toBeCloseTo(-0.25, 4);
  });

  it('cuts to typed times', () => {
    const audio = run(planExtraction('a.webm', options({ start: '2', end: '0:04.5' })));
    expect(audio.channels[0]?.length).toBe(20_000);
    const toEnd = run(planExtraction('a.webm', options({ start: '7.5' })));
    expect(toEnd.channels[0]?.length).toBe(20_000);
  });

  it('mixes to mono and fades when asked', () => {
    const plan = planExtraction('a.mov', options({ channels: 'mono', fadeIn: 1, fadeOut: 2 }));
    expect(plan.ops.map((op) => op.op)).toEqual(['channels', 'fade']);
    const audio = run(plan);
    expect(audio.channels.length).toBe(1);
    expect(audio.channels[0]?.[0]).toBe(0);
    expect(audio.channels[0]?.[40_000]).toBeCloseTo(0.125, 4);
    expect(Math.abs(audio.channels[0]?.[79_999] ?? 1)).toBeLessThan(0.001);
  });

  it('writes the bit depth chosen', () => {
    const wav24 = planExtraction('a.mp4', options({ format: 'wav24' }));
    const wav32f = planExtraction('a.mp4', options({ format: 'wav32f' }));
    expect(wav24.kind === 'wav' && wav24.output.bitDepth).toBe('24');
    expect(wav32f.kind === 'wav' && wav32f.output.bitDepth).toBe('32f');
  });

  it('plans MP3 extraction with bitrate, trim, mono and fades', () => {
    const plan = planExtraction(
      'Lecture.mp4',
      options({ format: 'mp3', bitrate: '256', start: '1:00', end: '2:00', channels: 'mono' }),
    );
    expect(plan).toEqual({
      kind: 'mp3',
      ops: [
        { op: 'trim', start: 60, end: 120 },
        { op: 'channels', mode: 'mono' },
      ],
      bitrateKbps: 256,
      name: 'Lecture.mp3',
    });
  });

  it('keeps Unicode names and gives a name to a file without one', () => {
    expect(planExtraction('Café 🎬 видео.mkv', options()).name).toBe('Café 🎬 видео.wav');
    expect(planExtraction('', options()).name).toBe('audio.wav');
    expect(planExtraction('', options({ format: 'mp3' })).name).toBe('audio.mp3');
  });

  it('refuses times that make no sense, with the reason', () => {
    expect(() => planExtraction('a.mp4', options({ start: '5', end: '5' }))).toThrow(
      'The end time must be after the start time.',
    );
    expect(() => planExtraction('a.mp4', options({ start: 'soon' }))).toThrow(
      '“soon” is not a time.',
    );
    try {
      planExtraction('a.mp4', options({ start: '1:30' }), 75);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ToolError);
      expect((error as ToolError).message).toBe('The start time is past the end of the video.');
      expect((error as ToolError).detail).toBe('This video is 1:15 long.');
    }
    // An unknown or broken duration is not held against the start time.
    expect(() => planExtraction('a.mp4', options({ start: '90' }), Number.NaN)).not.toThrow();
  });

  it('refuses fades that are out of range', () => {
    for (const fadeIn of [-1, 601, Number.NaN]) {
      expect(() => planExtraction('a.mp4', options({ fadeIn }))).toThrow(
        'Fades must be between 0 and 600 seconds.',
      );
    }
  });

  it('leaves a start past the decoded end to the engine', () => {
    const plan = planExtraction('a.mp4', options({ start: '20' }));
    if (plan.kind !== 'wav') throw new Error('expected wav');
    expect(() => render(soundtrack(), plan.ops, plan.output)).toThrow(
      'The start time is past the end of the audio.',
    );
  });
});
