import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRecorder, type MediaRecorderLike } from '@/engines/media-capture';
import { mp3Settings } from '@/lib/vendor/mp3';
import {
  FILE_STEM,
  MAX_RECORDING_BYTES,
  MAX_RECORDING_MS,
  MP3_KBPS,
  MP3_MAX_MS,
  WAV_MAX_MS,
  canConvertToMp3,
  canConvertToWav,
  clockText,
  convertedNote,
  describeRecording,
  meterReading,
  microphoneRequest,
  mp3Bitrate,
  mp3Name,
  mp3ProgressLabel,
  stopMessage,
  wavName,
} from './logic';
import meta from './meta';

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

  it('offers MP3 for the same recordings as WAV: both are made from the decoded samples', () => {
    expect(MP3_MAX_MS).toBe(WAV_MAX_MS);
    expect(canConvertToMp3(0)).toBe(false);
    expect(canConvertToMp3(-1)).toBe(false);
    expect(canConvertToMp3(1)).toBe(true);
    expect(canConvertToMp3(MP3_MAX_MS)).toBe(true);
    expect(canConvertToMp3(MP3_MAX_MS + 1)).toBe(false);
    expect(canConvertToMp3(Number.NaN)).toBe(false);
    expect(canConvertToMp3(MAX_RECORDING_MS)).toBe(false);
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

describe('MP3 export', () => {
  it('encodes one voice at 128 kbps and a stereo recording at 192', () => {
    expect(MP3_KBPS).toEqual({ mono: 128, stereo: 192 });
    expect(mp3Bitrate(1)).toBe(128);
    expect(mp3Bitrate(2)).toBe(192);
    // Anything wider is folded down to stereo before it is encoded.
    expect(mp3Bitrate(6)).toBe(192);
    expect(mp3Bitrate(0)).toBe(128);
  });

  it('asks for bitrates the encoder really writes at the rates a browser records', () => {
    for (const sampleRate of [44_100, 48_000]) {
      for (const channels of [1, 2]) {
        const bitrateKbps = mp3Bitrate(channels);
        expect(mp3Settings({ sampleRate, bitrateKbps })).toEqual({ sampleRate, bitrateKbps });
      }
    }
  });

  it('says what is happening while the MP3 is made', () => {
    expect(mp3ProgressLabel(null)).toBe('Reading the recording');
    expect(mp3ProgressLabel(0)).toBe('Encoding MP3');
    expect(mp3ProgressLabel(0.42)).toBe('Encoding MP3');
    expect(mp3ProgressLabel(1)).toBe('Encoding MP3');
  });

  it('says which copies are ready, and nothing before one is', () => {
    expect(convertedNote({ wav: false, mp3: false })).toBeNull();
    expect(convertedNote({ wav: true, mp3: false })).toBe(
      'The WAV is ready: open the arrow beside Save.',
    );
    expect(convertedNote({ wav: false, mp3: true })).toBe(
      'The MP3 is ready: open the arrow beside Save.',
    );
    expect(convertedNote({ wav: true, mp3: true })).toBe(
      'The WAV and the MP3 are ready: open the arrow beside Save.',
    );
  });

  it('loads the encoder only when an MP3 is asked for, never with the page', () => {
    const source = (file: string) => readFileSync(path.join(import.meta.dirname, file), 'utf8');
    const staticImports = (text: string) =>
      [...text.matchAll(/^import\s[^;]*?from\s+'([^']+)';/gms)].map((match) => match[1]);
    // The component reaches the converter, and the converter the encoder, by import() alone.
    const tool = source('Tool.tsx');
    expect(staticImports(tool)).not.toContain('./mp3');
    expect(staticImports(tool)).not.toContain('@/lib/vendor/mp3');
    expect(tool).toContain("await import('./mp3')");
    const converter = source('mp3.ts');
    expect(staticImports(converter)).not.toContain('@/lib/vendor/mp3');
    expect(staticImports(converter)).not.toContain('@/engines/audio-buffer');
    expect(converter).toContain("await import('@/lib/vendor/mp3')");
    expect(staticImports(source('logic.ts'))).not.toContain('@/lib/vendor/mp3');
  });

  it('is described as the code keeps it: every format named, MP3 on first use', () => {
    expect(meta.produces?.kinds).toEqual([
      'audio/webm',
      'audio/mp4',
      'audio/ogg',
      'audio/wav',
      'audio/mpeg',
    ]);
    expect(meta.description).toMatch(/WebM or M4A/);
    expect(meta.description).toMatch(/WAV or MP3/);
    expect(meta.description.length).toBeGreaterThanOrEqual(100);
    expect(meta.description.length).toBeLessThanOrEqual(160);
    const copy = [meta.intro, ...(meta.howItWorks ?? []), ...meta.faq.map((item) => item.a)].join(
      ' ',
    );
    expect(copy).toContain('128 kbps for a mono recording, 192 kbps for stereo');
    expect(copy).toContain('fetched from this site the first time you convert to MP3');
    expect(copy).toContain('converting to WAV work offline once this page has been opened');
    // The old answer said no browser could give an MP3. This tool now can.
    expect(copy).not.toMatch(/Neither can write MP3/);
  });
});

describe('names', () => {
  it('swaps the extension for WAV, whatever the name holds', () => {
    expect(wavName('voice-2026-12-05-143022.webm')).toBe('voice-2026-12-05-143022.wav');
    expect(wavName('voice-2026-12-05-143022.m4a')).toBe('voice-2026-12-05-143022.wav');
    expect(wavName('voix é 🎙.ogg')).toBe('voix é 🎙.wav');
    expect(FILE_STEM).toBe('voice');
  });

  it('swaps the extension for MP3, whatever the name holds', () => {
    expect(mp3Name('voice-2026-12-05-143022.webm')).toBe('voice-2026-12-05-143022.mp3');
    expect(mp3Name('voice-2026-12-05-143022.m4a')).toBe('voice-2026-12-05-143022.mp3');
    expect(mp3Name('voix é 🎙.ogg')).toBe('voix é 🎙.mp3');
    expect(mp3Name('take.final.webm')).toBe('take.final.mp3');
  });
});
