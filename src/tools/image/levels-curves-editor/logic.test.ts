import { describe, expect, it } from 'vitest';
import { applyLuts, isIdentityLut, type Pixels } from '@/engines/image-tone';
import { defaultValues } from '@/lib/fields';
import {
  adjustmentLuts,
  channelLut,
  curvePath,
  curvePoints,
  isNoChange,
  levelsOf,
  shownLut,
} from './logic';
import { fields, type Options } from './options';

const neutral = defaultValues(fields) as Options;
const withValues = (patch: Partial<Options>): Options => ({ ...neutral, ...patch });

function px(colors: number[][]): Pixels {
  return { width: colors.length, height: 1, data: Uint8ClampedArray.from(colors.flat()) };
}

describe('defaults', () => {
  it('change nothing', () => {
    expect(isNoChange(adjustmentLuts(neutral))).toBe(true);
    expect(levelsOf(neutral, 'red')).toEqual({
      inBlack: 0,
      inWhite: 255,
      gamma: 1,
      outBlack: 0,
      outWhite: 255,
    });
    expect(curvePoints(neutral, 'rgb')).toEqual([
      [0, 0],
      [64, 64],
      [128, 128],
      [192, 192],
      [255, 255],
    ]);
  });
});

describe('levels', () => {
  it('stretches every channel from the RGB settings', () => {
    const luts = adjustmentLuts(withValues({ rgbInBlack: 50, rgbInWhite: 200 }));
    // (125 - 50) / 150 of 255 = 127.5.
    expect([luts.red[125], luts.green[125], luts.blue[125]]).toEqual([128, 128, 128]);
    expect([luts.red[40], luts.blue[210]]).toEqual([0, 255]);
  });
  it('applies a channel’s gamma to that channel only', () => {
    const luts = adjustmentLuts(withValues({ blueGamma: 2 }));
    expect(luts.blue[64]).toBe(128);
    expect(isIdentityLut(luts.red)).toBe(true);
    expect(isIdentityLut(luts.green)).toBe(true);
  });
  it('limits the output range', () => {
    const luts = adjustmentLuts(withValues({ redOutBlack: 30, redOutWhite: 220 }));
    expect([luts.red[0], luts.red[255]]).toEqual([30, 220]);
  });
});

describe('curves', () => {
  it('passes through the moved point', () => {
    const lut = channelLut(withValues({ greenMidtones: 160 }), 'green');
    expect(lut[128]).toBe(160);
    expect([lut[0], lut[255]]).toEqual([0, 255]);
    for (let v = 1; v < 256; v++) expect(lut[v]!).toBeGreaterThanOrEqual(lut[v - 1]!);
  });
  it('builds an S-curve that adds contrast', () => {
    const lut = channelLut(withValues({ rgbShadows: 48, rgbHighlights: 208 }), 'rgb');
    expect(lut[64]).toBe(48);
    expect(lut[128]).toBe(128);
    expect(lut[192]).toBe(208);
  });
  it('applies the channel first, then RGB', () => {
    const options = withValues({ redOutWhite: 128, rgbOutBlack: 255, rgbOutWhite: 0 });
    // Red 255 -> 128 by its own Levels, then inverted by RGB: 255 - 128 = 127.
    expect(adjustmentLuts(options).red[255]).toBe(127);
    expect(adjustmentLuts(options).green[255]).toBe(0);
    expect(shownLut({ ...options, channel: 'red' })[255]).toBe(127);
    expect(shownLut({ ...options, channel: 'rgb' })[255]).toBe(0);
  });
});

describe('pixels and drawing', () => {
  it('changes colour channels and keeps alpha', () => {
    const luts = adjustmentLuts(withValues({ rgbOutBlack: 255, rgbOutWhite: 0 }));
    expect(Array.from(applyLuts(px([[0, 100, 255, 33]]), luts).data)).toEqual([255, 155, 0, 33]);
  });
  it('clamps nonsense values from a hand-edited link', () => {
    const luts = adjustmentLuts(withValues({ rgbGamma: NaN, rgbInWhite: -4, rgbInBlack: 900 }));
    expect(luts.red[253]).toBe(0);
    expect(luts.red[255]).toBe(255);
  });
  it('draws the identity as the diagonal', () => {
    const path = curvePath(channelLut(neutral, 'rgb'));
    expect(path.startsWith('M0 255L1 254')).toBe(true);
    expect(path.endsWith('L255 0')).toBe(true);
    expect(path.match(/L/g)).toHaveLength(255);
  });
});

describe('review probes', () => {
  it('stays a valid 0 to 255 table for crossed, reversed and wild settings', () => {
    const wild = withValues({
      rgbInBlack: 254,
      rgbInWhite: 1,
      rgbGamma: 0.1,
      rgbOutBlack: 255,
      rgbOutWhite: 0,
      rgbShadows: 255,
      rgbMidtones: 0,
      rgbHighlights: 255,
      redGamma: Number.NaN,
      greenShadows: -40,
      blueHighlights: 900,
    });
    const luts = adjustmentLuts(wild);
    for (const lut of [luts.red, luts.green, luts.blue]) {
      expect(lut).toHaveLength(256);
      for (const v of lut) expect(v >= 0 && v <= 255 && Number.isInteger(v)).toBe(true);
    }
  });

  it('inverts with reversed output levels, a known answer', () => {
    const lut = channelLut(withValues({ rgbOutBlack: 255, rgbOutWhite: 0 }), 'rgb');
    expect([lut[0], lut[128], lut[255]]).toEqual([255, 127, 0]);
  });

  it('applies to a large picture quickly and keeps alpha', () => {
    const size = 2000 * 1000;
    const data = new Uint8ClampedArray(size * 4);
    for (let i = 0; i < data.length; i++) data[i] = i % 256;
    const luts = adjustmentLuts(withValues({ rgbInBlack: 10, rgbMidtones: 150 }));
    const started = performance.now();
    const out = applyLuts({ data, width: 2000, height: 1000 }, luts);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(out.data[3]).toBe(3);
    expect(out.data[7]).toBe(7);
  });
});
