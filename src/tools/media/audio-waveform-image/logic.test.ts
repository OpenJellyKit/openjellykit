import { describe, expect, it } from 'vitest';
import { waveformPeaks } from '@/engines/audio-analysis';
import { defaultValues } from '@/lib/fields';
import {
  bucketCount,
  geometryToSvg,
  imageName,
  imageSize,
  measureFile,
  sampleAudio,
  waveformGeometry,
} from './logic';
import { fields, type Options } from './options';

const options = (overrides: Partial<Options> = {}): Options => ({
  ...defaultValues(fields),
  ...overrides,
});

/** Four buckets' worth of samples: loud, quiet, silent, half. */
const steps = () => waveformPeaks([Float32Array.from([0.8, -0.8, 0.2, -0.2, 0, 0, 0.4, -0.4])], 4);

describe('bucketCount and imageSize', () => {
  it('fits as many bars as the width allows', () => {
    expect(bucketCount(options({ width: 1200, barWidth: 4, gap: 2 }))).toBe(200);
    expect(bucketCount(options({ width: 100, barWidth: 1, gap: 0 }))).toBe(100);
    expect(bucketCount(options({ width: 100, barWidth: 50, gap: 50 }))).toBe(1);
    expect(bucketCount(options({ style: 'solid', width: 640 }))).toBe(640);
  });

  it('keeps sizes within what every browser can draw', () => {
    expect(imageSize(options({ width: 99_999, height: 5 }))).toEqual({ width: 4000, height: 20 });
    expect(imageSize(options({ width: Number.NaN, height: 300.4 }))).toEqual({
      width: 100,
      height: 300,
    });
  });
});

describe('waveformGeometry', () => {
  it('draws bars from each bucket’s peaks, scaled to the loudest', () => {
    const geometry = waveformGeometry(
      steps(),
      options({ width: 100, height: 100, barWidth: 22, gap: 4, style: 'bars' }),
    );
    expect(geometry.bars).toHaveLength(4);
    // Four bars of 22 with three gaps of 4 are 100 wide: no margin.
    expect(geometry.bars.map((bar) => bar.x)).toEqual([0, 26, 52, 78]);
    // The loudest (0.8) reaches both edges; 0.2 is a quarter of it.
    expect(geometry.bars[0]).toMatchObject({ y: 0, height: 100 });
    expect(geometry.bars[1]).toMatchObject({ y: 37.5, height: 25 });
    // Silence still shows as a one-pixel line through the middle.
    expect(geometry.bars[2]).toMatchObject({ y: 49.5, height: 1 });
    expect(geometry.radius).toBe(0);
  });

  it('measures against full scale when not fitting, and centres the bars', () => {
    const geometry = waveformGeometry(
      steps(),
      options({ width: 110, height: 100, barWidth: 22, gap: 4, fit: false }),
    );
    expect(geometry.bars[0]).toMatchObject({ x: 5, y: 10, height: 80 });
    expect(geometry.radius).toBe(11);
  });

  it('outlines the solid shape along the tops and back along the bottoms', () => {
    const geometry = waveformGeometry(steps(), options({ style: 'solid', width: 100, height: 20 }));
    expect(geometry.bars).toEqual([]);
    expect(geometry.outline).toHaveLength(400);
    expect(geometry.outline[0]).toEqual([0, 0]);
    expect(geometry.outline.at(-1)).toEqual([0, 20]);
  });

  it('keeps only real colours, and drops the background when transparent', () => {
    const geometry = waveformGeometry(
      steps(),
      options({ color: '"/><script>', transparent: false, background: '#ABCDEF' }),
    );
    expect(geometry.color).toBe('#000000');
    expect(geometry.background).toBe('#abcdef');
    expect(waveformGeometry(steps(), options()).background).toBeNull();
  });

  it('draws silence and empty audio as a flat line', () => {
    const silent = waveformPeaks([new Float32Array(1000)], 8192);
    const geometry = waveformGeometry(silent, options());
    expect(geometry.bars.every((bar) => bar.height === 1)).toBe(true);
    const empty = waveformPeaks([], 10);
    expect(waveformGeometry(empty, options()).bars.length).toBeGreaterThan(0);
  });
});

describe('geometryToSvg', () => {
  it('writes a standalone SVG with the same shapes', () => {
    const svg = geometryToSvg(
      waveformGeometry(
        steps(),
        options({ width: 100, height: 100, barWidth: 22, gap: 4, transparent: false }),
      ),
    );
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"')).toBe(
      true,
    );
    expect(svg).toContain('<rect width="100" height="100" fill="#ffffff"/>');
    expect(svg).toContain('<g fill="#0b7c78">');
    expect(svg).toContain('<rect x="26" y="37.5" width="22" height="25" rx="11"/>');
    // A bar shorter than its rounding gets a smaller radius, so it stays a pill.
    expect(svg).toContain('<rect x="52" y="49.5" width="22" height="1" rx="0.5"/>');
    expect(svg.endsWith('</svg>')).toBe(true);
  });

  it('writes the solid style as one polygon', () => {
    const svg = geometryToSvg(waveformGeometry(steps(), options({ style: 'solid', width: 100 })));
    expect(svg.match(/<polygon points="0,0 1,0 /)).not.toBeNull();
    expect(svg).not.toContain('<g ');
  });
});

describe('measureFile, imageName and sampleAudio', () => {
  it('measures the mix and each of the first two channels', () => {
    const left = new Float32Array(48_000).fill(0.5);
    const right = new Float32Array(48_000).fill(-0.25);
    const measured = measureFile({ sampleRate: 48_000, channels: [left, right] });
    expect(measured.channels).toBe(2);
    expect(measured.seconds).toBe(1);
    expect(measured.mix.max[0]).toBeCloseTo(0.125, 6);
    expect(measured.left.max[0]).toBe(0.5);
    expect(measured.right.min[0]).toBe(-0.25);
    const mono = measureFile({ sampleRate: 8000, channels: [left] });
    expect(mono.right).toBe(mono.mix);
  });

  it('names the image after the audio', () => {
    expect(imageName('Podcast ep. 4 – intro.mp3', 'png')).toBe(
      'Podcast ep. 4 – intro-waveform.png',
    );
    expect(imageName('', 'svg')).toBe('audio-waveform.svg');
  });

  it('has a sample with some shape to draw', () => {
    const audio = sampleAudio();
    expect(audio.channels[0]?.length).toBe(66_150);
    const geometry = waveformGeometry(measureFile(audio).mix, options());
    const heights = new Set(geometry.bars.map((bar) => Math.round(bar.height / 10)));
    expect(heights.size).toBeGreaterThan(3);
  });
});
