import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioData } from '@/engines/audio-buffer';
import type { EncodeMp3Options } from '@/lib/vendor/mp3';

/*
 * The converter with the browser's decoder and the LAME worker stood in for:
 * what is checked here is what it asks of them. The real encoder is run by
 * tool.e2e.ts, in every browser.
 */
const decoded: { audio: AudioData } = { audio: { sampleRate: 48_000, channels: [] } };
const calls: { decode: unknown[]; encode: EncodeMp3Options[] } = { decode: [], encode: [] };

vi.mock('@/engines/audio-buffer', () => ({
  decodeAudio: (blob: Blob, options: { signal?: AbortSignal }) => {
    calls.decode.push({ blob, signal: options.signal });
    return Promise.resolve(decoded.audio);
  },
  downmixToStereo: (audio: AudioData) => ({
    sampleRate: audio.sampleRate,
    channels: [audio.channels[0], audio.channels[1]],
  }),
}));

vi.mock('@/lib/vendor/mp3', () => ({
  encodeMp3: (options: EncodeMp3Options) => {
    calls.encode.push(options);
    options.onProgress?.(0.5);
    options.onProgress?.(1);
    return Promise.resolve(Uint8Array.from([0xff, 0xfb, 0x90, 0x00]));
  },
}));

const { recordingToMp3 } = await import('./mp3');

const channels = (count: number) => Array.from({ length: count }, () => new Float32Array(480));
const recording = new Blob(['take'], { type: 'audio/webm' });

beforeEach(() => {
  calls.decode.length = 0;
  calls.encode.length = 0;
});

describe('recordingToMp3', () => {
  it('encodes a mono recording at 128 kbps, at the rate it was decoded at', async () => {
    decoded.audio = { sampleRate: 48_000, channels: channels(1) };
    const mp3 = await recordingToMp3(recording);
    expect(mp3.type).toBe('audio/mpeg');
    expect(new Uint8Array(await mp3.arrayBuffer())).toEqual(
      Uint8Array.from([0xff, 0xfb, 0x90, 0x00]),
    );
    expect(calls.decode).toHaveLength(1);
    expect(calls.encode).toHaveLength(1);
    expect(calls.encode[0]).toMatchObject({ sampleRate: 48_000, bitrateKbps: 128 });
    expect(calls.encode[0]?.channels).toHaveLength(1);
    expect(calls.encode[0]?.quality).toBeUndefined();
  });

  it('encodes a stereo recording at 192 kbps', async () => {
    decoded.audio = { sampleRate: 44_100, channels: channels(2) };
    await recordingToMp3(recording);
    expect(calls.encode[0]).toMatchObject({ sampleRate: 44_100, bitrateKbps: 192 });
    expect(calls.encode[0]?.channels).toHaveLength(2);
  });

  it('folds a wider recording down to the two channels an MP3 holds', async () => {
    decoded.audio = { sampleRate: 48_000, channels: channels(6) };
    await recordingToMp3(recording);
    expect(calls.encode[0]?.channels).toHaveLength(2);
    expect(calls.encode[0]?.bitrateKbps).toBe(192);
  });

  it('reports progress from the start of encoding to its end', async () => {
    decoded.audio = { sampleRate: 48_000, channels: channels(1) };
    const seen: number[] = [];
    await recordingToMp3(recording, { onProgress: (fraction) => seen.push(fraction) });
    expect(seen).toEqual([0, 0.5, 1]);
  });

  it('hands the signal to the decoder and the encoder, so a new take cancels both', async () => {
    decoded.audio = { sampleRate: 48_000, channels: channels(1) };
    const controller = new AbortController();
    await recordingToMp3(recording, { signal: controller.signal });
    expect(calls.decode[0]).toMatchObject({ signal: controller.signal });
    expect(calls.encode[0]?.signal).toBe(controller.signal);
  });

  it('stops before decoding when it was cancelled first, and before encoding when cancelled during', async () => {
    decoded.audio = { sampleRate: 48_000, channels: channels(1) };
    const before = new AbortController();
    before.abort();
    await expect(recordingToMp3(recording, { signal: before.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(calls.decode).toHaveLength(0);
    expect(calls.encode).toHaveLength(0);

    const during = new AbortController();
    const work = recordingToMp3(recording, { signal: during.signal });
    during.abort();
    await expect(work).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls.encode).toHaveLength(0);
  });
});
