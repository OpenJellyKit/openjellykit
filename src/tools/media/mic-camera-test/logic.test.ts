import { describe, expect, it } from 'vitest';
import type { Readout } from '@/lib/readout';
import {
  TEST_SOUND,
  aspectRatio,
  cameraRequest,
  describeCamera,
  describeMicrophone,
  meterReading,
  microphoneRequest,
  sortSpeakers,
} from './logic';

/** The rows of a readout as label → value. */
function rows(readout: Readout): Record<string, string> {
  const out: Record<string, string> = {};
  for (const section of readout.sections) {
    if (section.kind !== 'rows') continue;
    for (const row of section.rows) out[row.label] = String(row.value);
  }
  return out;
}

describe('requests', () => {
  it('asks for the microphone with call processing on or off', () => {
    expect(microphoneRequest({ processing: true }, undefined)).toEqual({
      source: 'microphone',
      constraints: {
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      },
    });
    const raw = microphoneRequest({ processing: false }, 'mic-2');
    expect(raw.source === 'microphone' && raw.constraints.audio).toEqual({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      deviceId: { exact: 'mic-2' },
    });
  });

  it('asks for the camera at the size chosen', () => {
    const request = cameraRequest({ resolution: '1080p' }, 'cam-1');
    expect(request.source === 'camera' && request.constraints).toEqual({
      video: {
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        deviceId: { exact: 'cam-1' },
      },
      audio: false,
    });
    const best = cameraRequest({ resolution: 'best' }, undefined);
    expect(best.source === 'camera' && best.constraints.video).toEqual({
      width: { ideal: 4096 },
      height: { ideal: 2160 },
    });
  });
});

describe('sortSpeakers', () => {
  it('keeps audio outputs only, numbering those whose names are hidden', () => {
    expect(
      sortSpeakers([
        { deviceId: 'a', kind: 'audioinput', label: 'Built-in mic' },
        { deviceId: 'default', kind: 'audiooutput', label: 'Default – Headphones' },
        { deviceId: 'x', kind: 'audiooutput', label: '' },
        { deviceId: 'x', kind: 'audiooutput', label: '' },
        { deviceId: '', kind: 'audiooutput', label: 'No id' },
        { deviceId: 'y', kind: 'audiooutput', label: '  Écouteurs 🎧  ' },
        { deviceId: 'c', kind: 'videoinput', label: 'Camera' },
      ]),
    ).toEqual([
      { id: 'default', label: 'Default – Headphones', named: true },
      { id: 'x', label: 'Speaker 2', named: false },
      { id: 'y', label: 'Écouteurs 🎧', named: true },
    ]);
    expect(sortSpeakers([])).toEqual([]);
  });

  it('is not fooled by a device id like __proto__', () => {
    expect(sortSpeakers([{ deviceId: '__proto__', kind: 'audiooutput', label: 'Odd' }])).toEqual([
      { id: '__proto__', label: 'Odd', named: true },
    ]);
  });
});

describe('meterReading', () => {
  it('turns a level into a bar and words', () => {
    expect(meterReading(-30)).toEqual({ fraction: 0.5, text: '-30 dBFS' });
    expect(meterReading(-100)).toEqual({ fraction: 0, text: 'Silent' });
    expect(meterReading(-75)).toEqual({ fraction: 0, text: 'Silent' });
    expect(meterReading(0).fraction).toBe(1);
  });
});

describe('describeMicrophone', () => {
  it('reports what the browser delivered', () => {
    expect(
      rows(
        describeMicrophone('USB microphone', {
          sampleRate: 48_000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: false,
          autoGainControl: true,
          latency: 0.01,
        }),
      ),
    ).toEqual({
      Device: 'USB microphone',
      'Sample rate': '48,000 Hz',
      Channels: '1 (mono)',
      'Echo cancellation': 'On',
      'Noise suppression': 'Off',
      'Automatic gain': 'On',
      Latency: '10 ms',
    });
  });

  it('says what a browser does not report', () => {
    expect(rows(describeMicrophone('m', { echoCancellation: 'remote-only' }))).toMatchObject({
      'Echo cancellation': 'On',
    });
    expect(rows(describeMicrophone('', { channelCount: 2 }))).toMatchObject({
      Device: 'Not reported',
      'Sample rate': 'Not reported',
      Channels: '2 (stereo)',
      'Echo cancellation': 'Not reported',
      Latency: 'Not reported',
    });
    expect(
      rows(describeMicrophone('x', { channelCount: 6, sampleRate: Number.NaN })),
    ).toMatchObject({ Channels: '6', 'Sample rate': 'Not reported' });
  });
});

describe('describeCamera', () => {
  it('prefers the size of the frames arriving to what the settings claim', () => {
    expect(
      rows(
        describeCamera(
          'FaceTime HD Camera',
          { width: 1280, height: 720, frameRate: 30, facingMode: 'user' },
          { width: 640, height: 480 },
          { width: { max: 1920 }, height: { max: 1080 }, frameRate: { max: 60 } },
        ),
      ),
    ).toEqual({
      Device: 'FaceTime HD Camera',
      Resolution: '640 × 480',
      'Aspect ratio': '4:3',
      'Frame rate': '30 fps',
      Facing: 'Front (towards you)',
      'Most the camera offers': '1920 × 1080 at up to 60 fps',
    });
  });

  it('falls back to the settings, and says what is not known', () => {
    expect(
      rows(describeCamera('', { width: 1920, height: 1080, frameRate: 29.97 }, null, null)),
    ).toMatchObject({
      Resolution: '1920 × 1080',
      'Aspect ratio': '16:9',
      'Frame rate': '29.97 fps',
      Facing: 'Not reported',
      'Most the camera offers': 'This browser does not say',
    });
    expect(
      rows(describeCamera('c', { facingMode: 'environment' }, { width: 0, height: 0 }, {})),
    ).toMatchObject({ Resolution: 'Not reported', Facing: 'Back (away from you)' });
    expect(
      rows(describeCamera('c', {}, null, { width: { max: 4032 }, height: { max: 3024 } })),
    ).toMatchObject({ 'Most the camera offers': '4032 × 3024' });
  });
});

describe('aspectRatio', () => {
  it('reduces a frame size to its ratio', () => {
    expect(aspectRatio(1920, 1080)).toBe('16:9');
    expect(aspectRatio(1080, 1920)).toBe('9:16');
    expect(aspectRatio(640, 480)).toBe('4:3');
    expect(aspectRatio(1000, 1000)).toBe('1:1');
    expect(aspectRatio(1366, 768)).toBe('683:384');
    expect(aspectRatio(0, 480)).toBeNull();
    expect(aspectRatio(Number.NaN, 480)).toBeNull();
  });
});

describe('TEST_SOUND', () => {
  it('plays two separate, rising notes within about a second', () => {
    const [first, second] = TEST_SOUND;
    expect(first.frequency).toBeLessThan(second.frequency);
    expect(first.stop).toBeLessThan(second.start);
    expect(second.stop).toBeLessThanOrEqual(1.2);
  });
});
