import { describe, expect, it } from 'vitest';
import {
  FILE_STEM,
  MAX_PHOTOS,
  cameraRequest,
  countdownSteps,
  otherFacing,
  photoEncoding,
  photoName,
} from './logic';

describe('cameraRequest', () => {
  it('asks the front camera for its best size, with no sound', () => {
    expect(cameraRequest({ resolution: 'best' }, undefined, 'user')).toEqual({
      source: 'camera',
      constraints: {
        video: { width: { ideal: 4096 }, height: { ideal: 2160 }, facingMode: { ideal: 'user' } },
        audio: false,
      },
    });
  });

  it('prefers a chosen device to a facing direction', () => {
    expect(cameraRequest({ resolution: '720p' }, 'cam-2', 'environment').constraints.video).toEqual(
      { width: { ideal: 1280 }, height: { ideal: 720 }, deviceId: { exact: 'cam-2' } },
    );
  });

  it('switches between the front and back camera', () => {
    expect(otherFacing('user')).toBe('environment');
    expect(otherFacing('environment')).toBe('user');
  });
});

describe('photoEncoding', () => {
  it('writes PNG without a quality', () => {
    expect(photoEncoding({ format: 'png', quality: 40 })).toEqual({
      type: 'image/png',
      extension: 'png',
      quality: undefined,
    });
  });

  it('writes JPEG at the chosen quality, kept in range', () => {
    expect(photoEncoding({ format: 'jpeg', quality: 92 })).toEqual({
      type: 'image/jpeg',
      extension: 'jpg',
      quality: 0.92,
    });
    expect(photoEncoding({ format: 'jpeg', quality: 250 }).quality).toBe(1);
    expect(photoEncoding({ format: 'jpeg', quality: -3 }).quality).toBe(0.01);
    expect(photoEncoding({ format: 'jpeg', quality: 66.6 }).quality).toBe(0.67);
  });
});

describe('countdownSteps', () => {
  it('counts down whole seconds', () => {
    expect(countdownSteps('3')).toEqual([3, 2, 1]);
    expect(countdownSteps('10')).toHaveLength(10);
  });

  it('has no steps without a countdown, and never runs away', () => {
    expect(countdownSteps('0')).toEqual([]);
    expect(countdownSteps('')).toEqual([]);
    expect(countdownSteps('-4')).toEqual([]);
    expect(countdownSteps('abc')).toEqual([]);
    expect(countdownSteps('1e9')).toEqual([1]);
    expect(countdownSteps('99999')).toHaveLength(60);
  });
});

describe('photoName', () => {
  const at = new Date(2026, 11, 5, 14, 30, 22);

  it('dates each photo', () => {
    expect(photoName(at, 'jpg', [])).toBe('photo-2026-12-05-143022.jpg');
    expect(FILE_STEM).toBe('photo');
  });

  it('never repeats a name already kept, whatever its case', () => {
    expect(photoName(at, 'jpg', ['photo-2026-12-05-143022.jpg'])).toBe(
      'photo-2026-12-05-143022-2.jpg',
    );
    expect(
      photoName(at, 'png', ['PHOTO-2026-12-05-143022.PNG', 'photo-2026-12-05-143022-2.png']),
    ).toBe('photo-2026-12-05-143022-3.png');
  });

  it('stays unique across a full gallery taken in one second', () => {
    const names: string[] = [];
    for (let i = 0; i < MAX_PHOTOS; i += 1) names.push(photoName(at, 'jpg', names));
    expect(new Set(names).size).toBe(MAX_PHOTOS);
  });
});
