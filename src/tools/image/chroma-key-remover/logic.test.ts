import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { keyColor, outputName, removeScreen } from './logic';
import type { Options } from './options';

const base: Options = { screen: 'green', color: '#ff00ff', tolerance: 40, softness: 0, spill: 0 };

function pixels(...colors: number[][]): Uint8ClampedArray {
  return new Uint8ClampedArray(colors.flat());
}

describe('keyColor', () => {
  it('uses the studio colours and the custom one only when asked', () => {
    expect(keyColor({ screen: 'green', color: '#ff00ff' })).toEqual({ r: 0, g: 177, b: 64 });
    expect(keyColor({ screen: 'blue', color: '#ff00ff' })).toEqual({ r: 0, g: 71, b: 187 });
    expect(keyColor({ screen: 'custom', color: '#FF00FF' })).toEqual({ r: 255, g: 0, b: 255 });
    expect(() => keyColor({ screen: 'custom', color: 'magenta' })).toThrow(ToolError);
  });
});

describe('removeScreen', () => {
  it('removes a lit and a shaded green screen and keeps a person', () => {
    const data = pixels(
      [0, 177, 64, 255], // screen
      [40, 200, 80, 255], // brighter screen
      [0, 90, 30, 255], // screen in shadow
      [220, 170, 140, 255], // skin
      [30, 30, 40, 255], // dark hair
      [245, 245, 245, 255], // white shirt
    );
    const stats = removeScreen(data, 6, 1, base);
    expect([data[3], data[7], data[11], data[15], data[19], data[23]]).toEqual([
      0, 0, 0, 255, 255, 255,
    ]);
    expect(stats).toMatchObject({ cleared: 3, total: 6 });
  });

  it('removes a blue screen and keeps green clothing', () => {
    const data = pixels([0, 71, 187, 255], [20, 160, 60, 255]);
    removeScreen(data, 2, 1, { ...base, screen: 'blue' });
    expect([data[3], data[7]]).toEqual([0, 255]);
  });

  it('removes a custom screen colour', () => {
    const data = pixels([250, 10, 245, 255], [20, 160, 60, 255]);
    removeScreen(data, 2, 1, { ...base, screen: 'custom', color: '#ff00ff', tolerance: 10 });
    expect([data[3], data[7]]).toEqual([0, 255]);
  });

  it('takes green spill out of a kept edge pixel', () => {
    const data = pixels([0, 177, 64, 255], [150, 190, 140, 255]);
    removeScreen(data, 2, 1, { ...base, spill: 100 });
    expect([...data.subarray(4)]).toEqual([150, 145, 140, 255]);
  });

  it('says so when the screen colour is nowhere in the picture', () => {
    const data = pixels([220, 170, 140, 255], [0, 0, 0, 0]);
    expect(() => removeScreen(data, 2, 1, base)).toThrow(
      'No part of the picture was close enough to #00b140 to be removed',
    );
  });

  it('keys a large frame quickly', () => {
    const width = 1920;
    const height = 1080;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < data.length; i += 4)
      data.set(i % 8 ? [0, 177, 64, 255] : [200, 150, 120, 255], i);
    const started = performance.now();
    const stats = removeScreen(data, width, height, { ...base, softness: 20, spill: 50 });
    expect(performance.now() - started).toBeLessThan(2000);
    expect(stats.cleared).toBe((width * height) / 2);
  });
});

describe('outputName', () => {
  it('always names a PNG', () => {
    expect(outputName('take 3.MOV.jpg')).toBe('take 3.MOV-keyed.png');
    expect(outputName('素材.webp')).toBe('素材-keyed.png');
    expect(outputName('')).toBe('image-keyed.png');
  });
});
