import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { planFrame } from '@/engines/screenshot-frame';
import { describeFrame, fileName, frameLook, frameOptions, sampleSize } from './logic';
import { fields, type Options } from './options';

const defaults = defaultValues(fields) as Options;
const kinds = ['browser', 'mac', 'windows', 'phone', 'laptop'] as const;

describe('browser mockup options', () => {
  it('starts as a light browser window on a soft background', () => {
    expect(defaults.frame).toBe('browser');
    expect(frameLook(defaults)).toEqual({
      theme: 'light',
      title: '',
      address: 'example.com',
      bodyColor: '#1f2328',
      background: '#e9edf3',
    });
    expect(frameOptions(defaults)).toEqual({ kind: 'browser', shadow: 40, padding: 6, tilt: 0 });
  });

  it('drops the background when transparent is on', () => {
    expect(frameLook({ ...defaults, transparent: true }).background).toBeNull();
  });

  it('applies tilt to the laptop only', () => {
    expect(frameOptions({ ...defaults, frame: 'mac', tilt: 20 }).tilt).toBe(0);
    expect(frameOptions({ ...defaults, frame: 'laptop', tilt: 20 }).tilt).toBe(20);
  });

  it('shows a portrait sample on a phone and a desktop one elsewhere', () => {
    expect(sampleSize('phone')).toEqual({ width: 1080, height: 2340 });
    expect(sampleSize('laptop')).toEqual({ width: 1440, height: 900 });
  });

  it('plans every frame from the defaults at full resolution', () => {
    for (const frame of kinds) {
      const plan = planFrame(sampleSize(frame), frameOptions({ ...defaults, frame }), 1e8);
      expect(plan.scale).toBe(1);
      expect(plan.width).toBeGreaterThan(sampleSize(frame).width);
    }
  });
});

describe('names and descriptions', () => {
  it('names the file after the frame', () => {
    expect(kinds.map((frame) => fileName({ frame }))).toEqual([
      'browser-mockup',
      'mac-window',
      'windows-window',
      'phone-mockup',
      'laptop-mockup',
    ]);
  });

  it('describes the picture for screen readers, including the text shown', () => {
    const base = { title: '', address: '' };
    expect(describeFrame({ ...base, frame: 'browser', address: ' example.com ' })).toBe(
      'Screenshot in a browser window at example.com',
    );
    expect(describeFrame({ ...base, frame: 'browser' })).toBe('Screenshot in a browser window');
    expect(describeFrame({ ...base, frame: 'mac', title: 'Café ☕' })).toBe(
      'Screenshot in a Mac-style window titled Café ☕',
    );
    expect(describeFrame({ ...base, frame: 'windows', title: '   ' })).toBe(
      'Screenshot in a Windows-style window',
    );
    expect(describeFrame({ ...base, frame: 'phone' })).toBe('Screenshot on a phone');
    expect(describeFrame({ ...base, frame: 'laptop' })).toBe('Screenshot on a laptop');
  });
});
