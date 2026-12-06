import { describe, expect, it } from 'vitest';
import { mapCaptureError } from '@/engines/media-capture';
import { ToolError } from '@/lib/errors';
import {
  FILE_STEM,
  MAX_RECORDING_BYTES,
  MAX_RECORDING_MS,
  clockText,
  describeRecording,
  displayRequest,
  microphoneRequest,
  shouldRetryWithoutAudio,
  soundText,
  stopMessage,
  surfaceText,
} from './logic';

const named = (name: string) => Object.assign(new Error('raw'), { name });

describe('requests', () => {
  it('asks for the screen with its sound when that is on', () => {
    expect(displayRequest({ systemAudio: true })).toEqual({
      source: 'screen',
      options: { video: { frameRate: { ideal: 30 } }, audio: true },
    });
    expect(displayRequest({ systemAudio: false })).toMatchObject({ options: { audio: false } });
    expect(displayRequest({ systemAudio: true }, false)).toMatchObject({
      options: { audio: false },
    });
  });

  it('asks for the microphone with voice processing and no video', () => {
    expect(microphoneRequest()).toEqual({
      source: 'microphone',
      constraints: {
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      },
    });
  });
});

describe('shouldRetryWithoutAudio', () => {
  it('retries only a browser that refused the audio request itself', () => {
    for (const name of ['TypeError', 'NotSupportedError', 'OverconstrainedError']) {
      expect(shouldRetryWithoutAudio(mapCaptureError(named(name), 'screen'), true)).toBe(true);
      expect(shouldRetryWithoutAudio(named(name), true)).toBe(true);
    }
  });

  it('never retries a refusal by the person, a missing API, or a request without audio', () => {
    expect(shouldRetryWithoutAudio(mapCaptureError(named('NotAllowedError'), 'screen'), true)).toBe(
      false,
    );
    expect(
      shouldRetryWithoutAudio(new ToolError('This browser cannot record the screen.'), true),
    ).toBe(false);
    expect(shouldRetryWithoutAudio(named('TypeError'), false)).toBe(false);
    expect(shouldRetryWithoutAudio(null, true)).toBe(false);
    expect(shouldRetryWithoutAudio('TypeError', true)).toBe(false);
  });
});

describe('words', () => {
  it('names what was shared', () => {
    expect(surfaceText('monitor')).toBe('your screen');
    expect(surfaceText('window')).toBe('a window');
    expect(surfaceText('browser')).toBe('a browser tab');
    expect(surfaceText(undefined)).toBe('what you shared');
    expect(surfaceText('application')).toBe('what you shared');
  });

  it('says which sound is in the recording', () => {
    expect(soundText(true, true)).toBe('Sound: screen and microphone');
    expect(soundText(true, false)).toBe('Sound: screen only');
    expect(soundText(false, true)).toBe('Sound: microphone only');
    expect(soundText(false, false)).toBe('No sound');
  });

  it('explains every stop the person did not ask for here', () => {
    expect(stopMessage('user')).toBeNull();
    expect(stopMessage('error')).toBeNull();
    expect(stopMessage('track-ended')).toMatch(/Sharing was stopped/);
    expect(stopMessage('time-limit')).toMatch(/60-minute/);
    expect(stopMessage('size-limit')).toMatch(/1 GB/);
  });

  it('states the caps the copy promises', () => {
    expect(MAX_RECORDING_MS).toBe(60 * 60 * 1000);
    expect(MAX_RECORDING_BYTES).toBe(1024 ** 3);
    expect(clockText(MAX_RECORDING_MS)).toBe('1:00:00');
    expect(FILE_STEM).toBe('screen');
  });

  it('describes a finished recording', () => {
    const readout = describeRecording({
      durationMs: 125_000,
      bytes: 10 * 1024 ** 2,
      extension: 'mp4',
    });
    expect(readout.summary?.text).toBe('Recorded 2:05.');
    expect(readout.sections[0]).toMatchObject({
      stats: [{ value: '2:05' }, { value: '10 MB' }, { value: 'MP4' }],
    });
  });
});
