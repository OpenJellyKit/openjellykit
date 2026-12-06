import { describe, expect, it } from 'vitest';
import { createRecorder, type MediaRecorderLike } from '@/engines/media-capture';
import {
  FILE_STEM,
  MAX_RECORDING_BYTES,
  MAX_RECORDING_MS,
  cameraRequest,
  clockText,
  describeRecording,
  stopMessage,
} from './logic';

describe('cameraRequest', () => {
  it('asks for the front camera and the microphone by default', () => {
    expect(cameraRequest({ resolution: '720p', sound: true }, undefined, undefined)).toEqual({
      source: 'camera-and-microphone',
      constraints: {
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: { ideal: 'user' } },
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      },
    });
  });

  it('leaves the microphone alone when sound is off', () => {
    expect(cameraRequest({ resolution: '480p', sound: false }, 'cam', 'mic')).toEqual({
      source: 'camera',
      constraints: {
        video: { width: { ideal: 640 }, height: { ideal: 480 }, deviceId: { exact: 'cam' } },
        audio: false,
      },
    });
  });

  it('uses the chosen devices', () => {
    const request = cameraRequest({ resolution: 'best', sound: true }, 'cam-2', 'mic-2');
    if (request.source === 'screen') throw new Error('unexpected');
    expect(request.constraints.video).toMatchObject({ deviceId: { exact: 'cam-2' } });
    expect(request.constraints.audio).toMatchObject({ deviceId: { exact: 'mic-2' } });
  });
});

describe('caps and messages', () => {
  it('states the caps the copy promises', () => {
    expect(MAX_RECORDING_MS).toBe(30 * 60 * 1000);
    expect(MAX_RECORDING_BYTES).toBe(500 * 1024 * 1024);
    expect(FILE_STEM).toBe('webcam');
  });

  it('stops a recorder at the size cap and names the file from its bytes', async () => {
    const fake: MediaRecorderLike = {
      state: 'inactive',
      mimeType: 'video/mp4',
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
      kind: 'video',
      maxBytes: 1024,
      createRecorder: () => fake,
      timers: { setInterval: () => 0, clearInterval: () => {} },
    });
    recorder.start();
    const head = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70]);
    fake.ondataavailable?.({ data: new Blob([head]) });
    fake.ondataavailable?.({ data: new Blob([new Uint8Array(1024)]) });
    const result = await recorder.done;
    expect(result.reason).toBe('size-limit');
    expect(result.bytes).toBe(1024 + head.length);
    expect(result.extension).toBe('mp4');
    expect(stopMessage(result.reason)).toMatch(/500 MB/);
  });

  it('explains every stop the person did not ask for, and nothing else', () => {
    expect(stopMessage('user')).toBeNull();
    expect(stopMessage('error')).toBeNull();
    expect(stopMessage('time-limit')).toMatch(/30-minute/);
    expect(stopMessage('track-ended')).toMatch(/unplugged/);
  });

  it('reads the clock', () => {
    expect(clockText(0)).toBe('0:00');
    expect(clockText(MAX_RECORDING_MS)).toBe('30:00');
    expect(clockText(3_725_000)).toBe('1:02:05');
  });

  it('describes a finished recording', () => {
    expect(describeRecording({ durationMs: 9_400, bytes: 2048, extension: 'webm' })).toEqual({
      summary: { tone: 'ok', text: 'Recorded 0:09.' },
      sections: [
        {
          kind: 'stats',
          stats: [
            { label: 'Length', value: '0:09' },
            { label: 'Size', value: '2 KB' },
            { label: 'Format', value: 'WEBM' },
          ],
        },
      ],
    });
  });
});
