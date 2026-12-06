import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { colorReadout, contrastGrade, convertColor, parseColor } from './logic';

describe('convertColor', () => {
  it('converts a hex color to every notation', () => {
    const color = convertColor('#ff0000');
    expect(color.hex).toBe('#ff0000');
    expect(color.rgb).toBe('rgb(255 0 0)');
    expect(color.hsl).toBe('hsl(0 100% 50%)');
    expect(color.hwb).toBe('hwb(0 0% 0%)');
    expect(color.cmyk).toBe('cmyk(0% 100% 100% 0%)');
    expect(color.oklch).toBe('oklch(62.8% 0.2577 29.2)');
    expect(color.lab).toBe('lab(54.29 80.8 69.89)');
    expect(color.inGamut).toBe(true);
  });

  it('accepts every common input form for the same color', () => {
    const inputs = [
      '#336699',
      '336699',
      '#369',
      'rgb(51, 102, 153)',
      'rgb(51 102 153)',
      'hsl(210 50% 40%)',
      'hsl(210deg, 50%, 40%)',
    ];
    for (const input of inputs) expect(convertColor(input).hex, input).toBe('#336699');
  });

  it('understands named colors and ignores surrounding space and case', () => {
    expect(convertColor('rebeccapurple').hex).toBe('#663399');
    expect(convertColor('  TEAL ').rgb).toBe('rgb(0 128 128)');
  });

  it('handles black, white and greys without NaN', () => {
    expect(convertColor('#000').hsl).toBe('hsl(0 0% 0%)');
    expect(convertColor('#000').cmyk).toBe('cmyk(0% 0% 0% 100%)');
    expect(convertColor('#fff').oklch).toBe('oklch(100% 0 0)');
    expect(convertColor('#808080').hwb).toBe('hwb(0 50.2% 49.8%)');
    for (const value of Object.values(convertColor('#777')))
      expect(String(value)).not.toMatch(/NaN|undefined/);
  });

  it('carries alpha into every notation', () => {
    const color = convertColor('rgb(255 0 0 / 50%)');
    expect(color.alpha).toBe(0.5);
    expect(color.hex).toBe('#ff000080');
    expect(color.rgb).toBe('rgb(255 0 0 / 0.5)');
    expect(color.hsl).toBe('hsl(0 100% 50% / 0.5)');
    expect(convertColor('#ff000080').alpha).toBeCloseTo(0.502, 3);
  });

  it('round-trips through OKLCH', () => {
    const { oklch } = convertColor('#0b7c78');
    expect(convertColor(oklch).hex).toBe('#0b7c78');
  });

  it('gives back the same color when one of its own values is pasted in', () => {
    const notations = ['hex', 'rgb', 'hsl', 'hwb', 'oklab', 'lab', 'lch'] as const;
    // The grid takes 18 steps a channel and reaches both ends of each. The colors
    // listed first are among the hardest of all 16.7 million to get back: one
    // channel almost empty beside one almost full, where rounding costs the most.
    const inputs = [
      'rgb(5 254 252)',
      'rgb(0 252 221)',
      'rgb(2 255 20)',
      'rgb(8 255 20)',
      'rgb(9 255 0)',
      'rgb(1 15 255)',
      'rgb(8 12 255)',
    ];
    for (let r = 0; r <= 255; r += 15)
      for (let g = 0; g <= 255; g += 15)
        for (let b = 0; b <= 255; b += 15) inputs.push(`rgb(${r} ${g} ${b})`);

    const failures: string[] = [];
    for (const input of inputs) {
      const color = convertColor(input);
      for (const notation of notations) {
        const back = convertColor(color[notation]);
        if (back.hex !== color.hex) failures.push(`${color[notation]} became ${back.hex}`);
        if (!back.inGamut) failures.push(`${color[notation]} was called out of gamut`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('allows for rounding at the edge of sRGB, and for no more than that', () => {
    expect(convertColor('lab(100 0 0)')).toMatchObject({ hex: '#ffffff', inGamut: true });
    expect(convertColor('lab(0 0 0)')).toMatchObject({ hex: '#000000', inGamut: true });
    expect(convertColor('color(srgb 1.001 0 0)')).toMatchObject({ hex: '#ff0000', inGamut: true });
    expect(convertColor('color(srgb 1.01 0 0)').inGamut).toBe(false);
    expect(convertColor('color(srgb 0 -0.01 0)').inGamut).toBe(false);
    expect(convertColor('color(display-p3 1 0 0)').inGamut).toBe(false);
  });

  it('maps out-of-gamut colors to the nearest displayable one and says so', () => {
    const color = convertColor('oklch(70% 0.4 150)');
    expect(color.inGamut).toBe(false);
    expect(color.hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(color.oklch).toBe('oklch(70% 0.4 150)');
  });

  it('prints no hue or saturation for a color that has none', () => {
    const whites = [
      'lab(100 0 0)',
      'lch(100 0 0)',
      'oklab(100% 0 0)',
      'oklch(100% 0 0)',
      'color(display-p3 1 1 1)',
      'color(rec2020 1 1 1)',
    ];
    for (const white of whites) {
      const color = convertColor(white);
      expect(color.hsl, white).toBe('hsl(0 0% 100%)');
      expect(color.hwb, white).toBe('hwb(0 100% 0%)');
      expect(color.oklch, white).toBe('oklch(100% 0 0)');
      expect(color.lch, white).toBe('lch(100 0 0)');
    }
    const grey = convertColor('lab(50 0 0)');
    expect(grey.hsl).toBe('hsl(0 0% 46.6%)');
    expect(grey.hwb).toBe('hwb(0 46.6% 53.4%)');
    expect(grey.oklch).toBe('oklch(56.9% 0 0)');
    expect(convertColor('hsl(210 0% 50%)').hsl).toBe('hsl(0 0% 50%)');
  });

  it('keeps HSL and HWB within range for colors brought in from outside sRGB', () => {
    const inputs = [
      'color(display-p3 1 0 0)',
      'color(display-p3 0 1 0)',
      'color(display-p3 0 0 1)',
      'color(rec2020 1 0 0)',
      'color(rec2020 0 1 0)',
      'color(rec2020 0 0 1)',
      'color(srgb 1.2 -0.1 0.5)',
      'lab(60 120 -90)',
      'lab(100 40 40)',
    ];
    for (let hue = 0; hue < 360; hue += 15) inputs.push(`oklch(70% 0.4 ${hue})`);
    for (const input of inputs) {
      const color = convertColor(input);
      expect(color.inGamut, input).toBe(false);
      for (const text of [color.hsl, color.hwb]) {
        const [hue, first, second] = (text.match(/-?[\d.]+/g) ?? []).map(Number);
        expect(hue, `${input} gave ${text}`).toBeGreaterThanOrEqual(0);
        expect(hue, `${input} gave ${text}`).toBeLessThanOrEqual(360);
        for (const share of [first, second]) {
          expect(share, `${input} gave ${text}`).toBeGreaterThanOrEqual(0);
          expect(share, `${input} gave ${text}`).toBeLessThanOrEqual(100);
        }
      }
    }
  });

  it('clamps out-of-range rgb(), hsl() and hwb() values as browsers do', () => {
    // Each HEX is the computed value Chromium and Firefox report for that text.
    const cases = {
      'rgb(300 0 0)': '#ff0000',
      'rgb(-20 0 0)': '#000000',
      'rgb(255.4 0 0)': '#ff0000',
      'hsl(0 150% 50%)': '#ff0000',
      'hsl(0 150% 75%)': '#ff8080',
      'hsl(120 200% 25%)': '#008000',
      'hsl(0 -50% 50%)': '#808080',
      'hsl(0 50% 150%)': '#ffffff',
      'hsl(0 50% -10%)': '#000000',
      'hwb(0 -20% 0%)': '#ff0000',
      'hwb(0 150% 0%)': '#ffffff',
    };
    for (const [input, hex] of Object.entries(cases))
      expect(convertColor(input), input).toMatchObject({ hex, inGamut: true });
    expect(convertColor('rgba(300, 0, 0, 0.5)')).toMatchObject({ hex: '#ff000080', inGamut: true });
    expect(convertColor('rgb(300 0 0)').contrastWhite).toBeCloseTo(4, 2);
  });

  it('does not clamp color(srgb …), which may leave sRGB', () => {
    const color = convertColor('color(srgb 1.2 0 0)');
    expect(color.inGamut).toBe(false);
    expect(color.hex).not.toBe('#ff0000');
  });

  it('reads a none channel as zero', () => {
    const black = convertColor('rgb(none 0 0)');
    expect(black.hex).toBe('#000000');
    expect(black.cmyk).toBe('cmyk(0% 0% 0% 100%)');
    expect(black.contrastWhite).toBeCloseTo(21, 5);
    expect(black.contrastBlack).toBeCloseTo(1, 5);

    // Each HEX is the pixel Chromium, Firefox and WebKit paint for that text.
    expect(convertColor('rgb(255 none 0)').hex).toBe('#ff0000');
    expect(convertColor('rgb(none none none)').hex).toBe('#000000');
    expect(convertColor('hsl(none 50% 50%)').hex).toBe('#bf4040');
    expect(convertColor('hsl(120 none 50%)').hex).toBe('#808080');
    expect(convertColor('hsl(120 50% none)').hex).toBe('#000000');
    expect(convertColor('oklch(50% 0.1 none)').hex).toBe('#904961');
    expect(convertColor('oklch(50% 0.1 none)').oklch).toBe('oklch(50% 0.1 0)');
    expect(convertColor('color(srgb none 1 1)').hex).toBe('#00ffff');

    const inputs = [
      'rgb(none 0 0)',
      'hwb(10 none 10%)',
      'oklch(none 0.1 30)',
      'oklch(50% none 30)',
      'oklab(none 0.1 0.1)',
      'lab(none 10 10)',
      'lch(none 10 10)',
      'color(display-p3 none 1 1)',
    ];
    for (const input of inputs)
      for (const value of Object.values(convertColor(input)))
        expect(String(value), input).not.toMatch(/NaN|undefined|null/);
  });

  it('reads a none alpha as fully transparent', () => {
    expect(convertColor('rgb(0 0 0 / none)')).toMatchObject({ alpha: 0, hex: '#00000000' });
    expect(convertColor('oklch(50% 0.1 30 / none)').alpha).toBe(0);
    expect(convertColor('color(srgb 1 0 0 / none)').rgb).toBe('rgb(255 0 0 / 0)');
  });

  it('offers CSS a browser accepts, whatever form was typed', () => {
    expect(convertColor('00ff00').css).toBe('#00ff00');
    expect(convertColor('0b7c7880').css).toBe('#0b7c7880');
    expect(convertColor('  TEAL ').css).toBe('#008080');
    expect(convertColor('rgb(none 0 0)').css).toBe('#000000');
    // A wide-gamut color keeps its own notation so that a wide-gamut screen can show it.
    expect(convertColor('oklch(70% 0.4 150 / 0.5)').css).toBe('oklch(70% 0.4 150 / 0.5)');
  });

  it('computes WCAG contrast ratios', () => {
    expect(convertColor('#000').contrastWhite).toBeCloseTo(21, 5);
    expect(convertColor('#fff').contrastWhite).toBeCloseTo(1, 5);
    expect(convertColor('#767676').contrastWhite).toBeCloseTo(4.54, 2);
  });

  it('measures the contrast of a translucent color over the least helpful backdrop', () => {
    // Half-transparent black over white is the grey rgb(127.5 127.5 127.5).
    const luminance = ((0.5 + 0.055) / 1.055) ** 2.4;
    const half = convertColor('rgb(0 0 0 / 0.5)');
    expect(half.contrastWhite).toBeCloseTo(1.05 / (luminance + 0.05), 6);
    expect(half.contrastBlack).toBeCloseTo(1, 6);

    // 60% black over white is exactly #666666, and 60% white over black #999999.
    const scrim = convertColor('rgb(0 0 0 / 0.6)');
    expect(scrim.contrastWhite).toBeCloseTo(5.74, 2);
    expect(scrim.contrastWhite).toBeCloseTo(convertColor('#666').contrastWhite, 6);
    const veil = convertColor('rgb(255 255 255 / 0.6)');
    expect(veil.contrastBlack).toBeCloseTo(convertColor('#999').contrastBlack, 6);
    expect(veil.contrastWhite).toBeCloseTo(1, 6);

    const clear = convertColor('transparent');
    expect(clear.contrastWhite).toBeCloseTo(1, 6);
    expect(clear.contrastBlack).toBeCloseTo(1, 6);
  });
});

describe('parseColor', () => {
  it('rejects empty and unrecognised input', () => {
    expect(() => parseColor('')).toThrow(/Enter a color/);
    expect(() => parseColor('not-a-color')).toThrow(ToolError);
    expect(() => parseColor('#12')).toThrow(ToolError);
    expect(() => parseColor('rgb(1,2)')).toThrow(ToolError);
  });
});

describe('contrastGrade', () => {
  it('uses the WCAG thresholds', () => {
    expect(contrastGrade(7).label).toBe('AAA');
    expect(contrastGrade(6.99).label).toBe('AA');
    expect(contrastGrade(4.5).label).toBe('AA');
    expect(contrastGrade(4.49).label).toBe('AA for large text only');
    expect(contrastGrade(2.99)).toEqual({ label: 'Fails', tone: 'danger' });
  });
});

describe('colorReadout', () => {
  it('lists the notations with copy buttons', () => {
    const readout = colorReadout('#0b7c78');
    const rows = readout.sections.flatMap((section) =>
      section.kind === 'rows' ? section.rows : [],
    );
    expect(rows.find((row) => row.label === 'HEX')).toMatchObject({ value: '#0b7c78', copy: true });
    expect(rows.map((row) => row.label)).toEqual(
      expect.arrayContaining(['RGB', 'HSL', 'HWB', 'OKLCH', 'OKLab', 'LAB', 'LCH', 'CMYK']),
    );
  });

  it('warns about wide-gamut input', () => {
    expect(colorReadout('oklch(70% 0.4 150)').sections[0]).toMatchObject({
      kind: 'note',
      tone: 'warn',
    });
  });

  it('does not warn about values that only look out of range', () => {
    for (const input of ['lab(100 0 0)', 'rgb(300 0 0)', 'hsl(0 150% 50%)', 'rgb(none 0 0)'])
      expect(colorReadout(input).sections[0]?.kind, input).toBe('rows');
  });

  const contrastRows = (input: string) =>
    colorReadout(input)
      .sections.flatMap((section) => (section.kind === 'rows' ? section.rows : []))
      .filter((row) => row.label.startsWith('With '));

  it('grades the contrast of a color written with none', () => {
    expect(contrastRows('rgb(none 0 0)')).toMatchObject([
      { label: 'With white text', value: '21 : 1', hint: 'AAA' },
      { label: 'With black text', value: '1 : 1', hint: 'Fails' },
    ]);
  });

  it('does not promise contrast that a translucent color cannot guarantee', () => {
    for (const input of ['transparent', 'rgb(0 0 0 / 0.05)']) {
      const readout = colorReadout(input);
      for (const row of contrastRows(input)) expect(row.hint, input).toBe('Fails');
      expect(readout.sections.at(-1), input).toMatchObject({
        kind: 'note',
        tone: 'info',
        text: expect.stringMatching(/translucent.*lowest/),
      });
    }
    expect(contrastRows('rgb(0 0 0 / 0.05)')[0]?.value).toBe('1.12 : 1');
    expect(colorReadout('#000').sections.at(-1)?.kind).toBe('rows');
  });
});
