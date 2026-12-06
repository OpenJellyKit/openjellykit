import { describe as group, expect, it } from 'vitest';
import {
  canvasSize,
  confusablePairs,
  describe,
  GAP,
  kindName,
  MAX_SIDE,
  mappingText,
  paneSize,
  parsePalette,
  simulateImage,
  simulatePalette,
  SWATCH,
} from './logic';
import type { Options } from './options';

const options: Options = {
  kind: 'deutan',
  severity: 100,
  layout: 'side',
  palette: '#0b7c78 #e4572e #f3a712',
};

group('parsePalette', () => {
  it('splits on spaces, commas, semicolons and new lines, keeping functions whole', () => {
    const colors = parsePalette('#fff, rgb(255 0 0);\n hsl(240 100% 50%)  teal');
    expect(colors).toHaveLength(4);
    expect(colors[1]).toEqual({ r: 1, g: 0, b: 0 });
  });

  it('accepts bare hex and drops alpha', () => {
    expect(parsePalette('ff0000 #00ff0080')).toEqual([
      { r: 1, g: 0, b: 0 },
      { r: 0, g: 1, b: 0 },
    ]);
  });

  it('says which color is wrong, by position', () => {
    expect(() => parsePalette('#fff #zzz')).toThrow(
      'Color 2, “#zzz”, is not a color this tool recognises.',
    );
    expect(() => parsePalette('#fff 🎨')).toThrow('Color 2, “🎨”');
  });

  it('refuses an empty palette and one that is too long', () => {
    expect(() => parsePalette('  ,; \n')).toThrow('Enter at least one color, or choose an image.');
    expect(() => parsePalette('#000 '.repeat(49))).toThrow('That is 49 colors.');
    expect(parsePalette('#000 '.repeat(48))).toHaveLength(48);
  });
});

group('simulatePalette', () => {
  it('keeps white, black and greys unchanged', () => {
    const out = simulatePalette(parsePalette('#ffffff #000000 #808080'), 'protan', 100);
    expect(out.map((entry) => entry.simulated)).toEqual(['#ffffff', '#000000', '#808080']);
  });

  it('changes nothing at 0% severity', () => {
    const out = simulatePalette(parsePalette('#e4572e #4c9f38'), 'tritan', 0);
    expect(out.map((entry) => entry.simulated)).toEqual(['#e4572e', '#4c9f38']);
  });

  it('turns colors grey with achromatopsia', () => {
    const [entry] = simulatePalette(parsePalette('#ff0000'), 'achroma', 100);
    expect(entry!.simulated).toMatch(/^#([0-9a-f]{2})\1\1$/);
  });

  it('writes a mapping', () => {
    const out = simulatePalette(parsePalette('#000 #fff'), 'deutan', 100);
    expect(mappingText(out)).toBe('#000000 → #000000\n#ffffff → #ffffff');
  });
});

group('confusablePairs', () => {
  it('flags the classic red and green confusion for deuteranopia', () => {
    const palette = simulatePalette(parsePalette('#d62728 #2ca02c #1f77b4'), 'deutan', 100);
    const pairs = confusablePairs(palette);
    expect(pairs).toContainEqual(['#d62728', '#2ca02c']);
    expect(pairs.flat()).not.toContain('#1f77b4');
  });

  it('flags nothing at 0% severity or for colors that were already close', () => {
    const palette = simulatePalette(parsePalette('#d62728 #2ca02c'), 'deutan', 0);
    expect(confusablePairs(palette)).toEqual([]);
    const near = simulatePalette(parsePalette('#808080 #828282'), 'deutan', 100);
    expect(confusablePairs(near)).toEqual([]);
  });
});

group('sizes', () => {
  it('scales the longest side of a pane down to the cap, never up', () => {
    expect(paneSize({ width: 4000, height: 3000 })).toEqual({ width: MAX_SIDE, height: 1536 });
    expect(paneSize({ width: 300, height: 200 })).toEqual({ width: 300, height: 200 });
    expect(paneSize({ width: 1, height: 100000 })).toEqual({ width: 1, height: MAX_SIDE });
  });

  it('puts two panes and a gap side by side', () => {
    expect(canvasSize(options, { width: 100, height: 50 })).toEqual({
      width: 200 + GAP,
      height: 50,
    });
    expect(canvasSize({ ...options, layout: 'simulated' }, { width: 100, height: 50 })).toEqual({
      width: 100,
      height: 50,
    });
  });

  it('sizes the palette by its count and survives a bad palette', () => {
    expect(canvasSize(options, null)).toEqual({
      width: SWATCH.width * 2 + GAP,
      height: SWATCH.height * 3,
    });
    expect(canvasSize({ ...options, palette: 'nope' }, null).height).toBe(SWATCH.height);
  });
});

group('simulateImage', () => {
  it('rewrites RGB and keeps alpha', () => {
    const data = new Uint8ClampedArray([255, 0, 0, 77]);
    simulateImage(data, { ...options, kind: 'achroma' });
    expect(data[0]).toBe(data[1]);
    expect(data[1]).toBe(data[2]);
    expect(data[3]).toBe(77);
  });
});

group('names and descriptions', () => {
  it('names full and partial deficiencies', () => {
    expect(kindName('protan', 100)).toBe('protanopia');
    expect(kindName('deutan', 60)).toBe('deuteranomaly at 60%');
    expect(kindName('achroma', 50)).toBe('partial color loss at 50%');
  });

  it('describes the preview for screen readers', () => {
    expect(describe(options)).toContain('on the left');
    expect(describe({ ...options, layout: 'simulated', kind: 'tritan' })).toBe(
      'Preview: how it might look with tritanopia.',
    );
  });
});
