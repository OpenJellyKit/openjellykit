import { describe, expect, it } from 'vitest';
import { createRecorder, type MediaRecorderLike } from '@/engines/media-capture';
import {
  FILE_STEM,
  MAX_RECORDING_BYTES,
  MAX_RECORDING_MS,
  WAV_MAX_MS,
  canConvertToWav,
  clockText,
  describeRecording,
  meterReading,
  microphoneRequest,
  stopMessage,
  wavName,
} from './logic';

describe('microphoneRequest', () => {
  it('asks for voice processing by default and for no video', () => {
    expect(microphoneRequest({ voice: true }, undefined)).toEqual({
      source: 'microphone',
      constraints: {
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      },
    });
  });

  it('takes the sound as it is, from a chosen device, when clean-up is off', () => {
    expect(microphoneRequest({ voice: false }, 'usb-mic').constraints.audio).toEqual({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      deviceId: { exact: 'usb-mic' },
    });
  });
});

describe('limits', () => {
  it('offers WAV only for recordings the decoder budget can hold', () => {
    expect(canConvertToWav(0)).toBe(false);
    expect(canConvertToWav(1)).toBe(true);
    expect(canConvertToWav(WAV_MAX_MS)).toBe(true);
    expect(canConvertToWav(WAV_MAX_MS + 1)).toBe(false);
    // 20 minutes of 48 kHz stereo float fits the audio-buffer engine's 512 MiB.
    expect((WAV_MAX_MS / 1000) * 48_000 * 2 * 4).toBeLessThan(512 * 1024 * 1024);
  });

  it('states the caps the copy promises', () => {
    expect(MAX_RECORDING_MS).toBe(60 * 60 * 1000);
    expect(MAX_RECORDING_BYTES).toBe(200 * 1024 * 1024);
  });

  it('stops a real recorder at the 60-minute cap', async () => {
    let now = 0;
    let tick = () => {};
    const fake: MediaRecorderLike = {
      state: 'inactive',
      mimeType: 'audio/webm',
      ondataavailable: null,
      onstop: null,
      onerror: null,
      start() {},
      stop() {
        queueMicrotask(() => this.onstop?.());
      },
    };
    const stream = { getTracks: () => [] } as unknown as MediaStream;
    const recorder = createRecorder(stream, {
      kind: 'audio',
      maxMs: MAX_RECORDING_MS,
      now: () => now,
      createRecorder: () => fake,
      timers: {
        setInterval: (callback) => {
          tick = callback;
          return 0;
        },
        clearInterval: () => {},
      },
    });
    recorder.start();
    now = MAX_RECORDING_MS;
    tick();
    const result = await recorder.done;
    expect(result.reason).toBe('time-limit');
    expect(stopMessage(result.reason)).toMatch(/60-minute limit/);
  });
});

describe('messages', () => {
  it('explains every stop the person did not ask for, and nothing else', () => {
    expect(stopMessage('user')).toBeNull();
    expect(stopMessage('error')).toBeNull();
    expect(stopMessage('size-limit')).toMatch(/size limit/);
    expect(stopMessage('track-ended')).toMatch(/unplugged/);
  });

  it('reads the clock in minutes and seconds', () => {
    expect(clockText(0)).toBe('0:00');
    expect(clockText(999)).toBe('0:00');
    expect(clockText(61_500)).toBe('1:01');
    expect(clockText(MAX_RECORDING_MS)).toBe('1:00:00');
    expect(clockText(-5)).toBe('0:00');
  });

  it('puts levels on the meter in words', () => {
    expect(meterReading(-100)).toEqual({ fraction: 0, text: 'Silent' });
    expect(meterReading(-75)).toEqual({ fraction: 0, text: 'Silent' });
    expect(meterReading(-30)).toEqual({ fraction: 0.5, text: '-30 dBFS' });
    expect(meterReading(0)).toEqual({ fraction: 1, text: '0 dBFS' });
  });

  it('describes a finished recording', () => {
    const readout = describeRecording({ durationMs: 83_000, bytes: 1_572_864, extension: 'm4a' });
    expect(readout.summary).toEqual({ tone: 'ok', text: 'Recorded 1:23.' });
    expect(readout.sections[0]).toEqual({
      kind: 'stats',
      stats: [
        { label: 'Length', value: '1:23' },
        { label: 'Size', value: '1.5 MB' },
        { label: 'Format', value: 'M4A' },
      ],
    });
  });
});

describe('names', () => {
  it('swaps the extension for WAV, whatever the name holds', () => {
    expect(wavName('voice-2026-12-05-143022.webm')).toBe('voice-2026-12-05-143022.wav');
    expect(wavName('voice-2026-12-05-143022.m4a')).toBe('voice-2026-12-05-143022.wav');
    expect(wavName('voix é 🎙.ogg')).toBe('voix é 🎙.wav');
    expect(FILE_STEM).toBe('voice');
  });
});
