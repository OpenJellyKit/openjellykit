import { describe, expect, it } from 'vitest';
import {
  centredBaseline,
  centredStart,
  containRect,
  downscaleSteps,
  fitFontSize,
  fontCss,
  hasEmoji,
  htmlTags,
  ICO_SIZES,
  iconLayout,
  iconText,
  manifestJson,
  PNG_FILES,
  startingFontSize,
} from './logic';

const base = { shape: 'none' as const, padding: 0, tileColor: '#112233' };

describe('iconLayout', () => {
  it('fills the whole icon with no padding and no background', () => {
    expect(iconLayout(32, base)).toEqual({
      tile: null,
      content: { x: 0, y: 0, width: 32, height: 32 },
    });
  });

  it('insets the content by the padding on each side', () => {
    expect(iconLayout(100, { ...base, padding: 10 }).content).toEqual({
      x: 10,
      y: 10,
      width: 80,
      height: 80,
    });
  });

  it('clamps the padding to 0 to 40 percent', () => {
    expect(iconLayout(100, { ...base, padding: 90 }).content.width).toBeCloseTo(20);
    expect(iconLayout(100, { ...base, padding: -5 }).content.width).toBe(100);
  });

  it('gives each shape its radius', () => {
    expect(iconLayout(100, { ...base, shape: 'square' }).tile).toEqual({
      shape: 'square',
      radius: 0,
      color: '#112233',
    });
    expect(iconLayout(100, { ...base, shape: 'rounded' }).tile?.radius).toBeCloseTo(22);
    expect(iconLayout(100, { ...base, shape: 'circle' }).tile?.radius).toBe(50);
  });

  it('keeps content inside a circle', () => {
    const { content } = iconLayout(100, { ...base, shape: 'circle' });
    expect(content.width).toBe(80);
    expect(content.x).toBe(10);
    // The content's corners lie inside the circle.
    const corner = Math.hypot(content.x - 50, content.y - 50);
    expect(corner).toBeLessThan(57);
  });

  it('makes the touch icon an opaque square, white when there is no background', () => {
    expect(iconLayout(180, base, true).tile).toEqual({
      shape: 'square',
      radius: 0,
      color: '#ffffff',
    });
    expect(iconLayout(180, { ...base, shape: 'circle' }, true).tile).toMatchObject({
      shape: 'square',
      color: '#112233',
    });
  });

  it('never makes an empty content box', () => {
    expect(iconLayout(1, { ...base, padding: 40 }).content.width).toBe(1);
  });
});

describe('containRect', () => {
  const box = { x: 10, y: 10, width: 100, height: 100 };
  it('fits a wide picture across and centres it vertically', () => {
    expect(containRect({ width: 400, height: 200 }, box)).toEqual({
      x: 10,
      y: 35,
      width: 100,
      height: 50,
    });
  });
  it('fits a tall picture down and centres it across', () => {
    expect(containRect({ width: 50, height: 200 }, box)).toEqual({
      x: 47.5,
      y: 10,
      width: 25,
      height: 100,
    });
  });
  it('scales a small picture up', () => {
    expect(containRect({ width: 10, height: 10 }, box)).toEqual(box);
  });
  it('returns an empty rectangle for an empty picture', () => {
    expect(containRect({ width: 0, height: 10 }, box).width).toBe(0);
  });
});

describe('iconText', () => {
  it('trims and accepts one to three characters', () => {
    expect(iconText('  AB ')).toBe('AB');
    expect(iconText('Zoë')).toBe('Zoë');
    expect(iconText('漢字')).toBe('漢字');
  });
  it('counts an emoji sequence as one character', () => {
    expect(iconText('👩‍💻')).toBe('👩‍💻');
    expect(iconText('🇳🇿A')).toBe('🇳🇿A');
  });
  it('refuses empty and long text', () => {
    expect(() => iconText('')).toThrow('Type one to three characters to put on the icon.');
    expect(() => iconText('   ')).toThrow('Type one to three characters');
    expect(() => iconText('ABCD')).toThrow('The icon fits at most 3 characters; this text has 4.');
    expect(() => iconText('x'.repeat(10_000))).toThrow('this text has 10000');
  });
});

describe('hasEmoji', () => {
  it('finds pictographs, not letters or symbols', () => {
    expect(hasEmoji('🚀')).toBe(true);
    expect(hasEmoji('A❤')).toBe(true);
    expect(hasEmoji('AB')).toBe(false);
    expect(hasEmoji('é#')).toBe(false);
  });
});

describe('font sizing', () => {
  it('starts smaller for more characters', () => {
    expect(startingFontSize(100, 1)).toBe(80);
    expect(startingFontSize(100, 2)).toBe(62);
    expect(startingFontSize(100, 3)).toBe(46);
  });
  it('shrinks to fit the tighter side and never grows', () => {
    const max = { width: 100, height: 100 };
    expect(fitFontSize(80, { width: 200, height: 50 }, max)).toBe(40);
    expect(fitFontSize(80, { width: 50, height: 160 }, max)).toBe(50);
    expect(fitFontSize(80, { width: 10, height: 10 }, max)).toBe(80);
    expect(fitFontSize(80, { width: 0, height: 0 }, max)).toBe(80);
  });
  it('writes a canvas font shorthand', () => {
    expect(fontCss(40, 'serif', true)).toBe('700 40px ui-serif, Georgia, "Times New Roman", serif');
    expect(fontCss(12.3456, 'mono', false)).toMatch(/^400 12\.35px ui-monospace/);
    expect(fontCss(0, 'sans', false)).toMatch(/^400 1px /);
  });
  it('centres the ink of the text', () => {
    const box = { x: 0, y: 0, width: 100, height: 100 };
    // Ink 60 tall, 40 above the baseline and 20 below: the baseline sits 10 below the middle.
    expect(centredBaseline(box, 40, 20)).toBe(60);
    // Ink from 2 before to 38 after the start point: start at 50 - 18.
    expect(centredStart(box, 2, 38)).toBe(32);
  });
});

describe('files', () => {
  it('has the standard sizes', () => {
    expect([...ICO_SIZES]).toEqual([16, 32, 48]);
    expect(PNG_FILES.map((file) => file.size)).toEqual([16, 32, 180, 192, 512]);
    expect(PNG_FILES.filter((file) => file.opaque).map((file) => file.name)).toEqual([
      'apple-touch-icon.png',
    ]);
  });

  it('links every file in the HTML tags', () => {
    const tags = htmlTags('#0b7c78');
    for (const name of ['favicon.ico', 'apple-touch-icon.png', 'site.webmanifest']) {
      expect(tags).toContain(`/${name}`);
    }
    expect(tags).toContain('<meta name="theme-color" content="#0b7c78">');
    expect(tags.split('\n')).toHaveLength(6);
  });

  it('writes a manifest that names the large icons', () => {
    const json = JSON.parse(
      manifestJson({
        appName: '  Café "Ünïcode" Bakery & Co ',
        themeColor: '#000000',
        shape: 'circle',
        tileColor: '#abcdef',
      }),
    ) as Record<string, unknown>;
    expect(json.name).toBe('Café "Ünïcode" Bakery & Co');
    expect(json.short_name).toBe('Café "Ünïcod');
    expect(json.background_color).toBe('#abcdef');
    expect(json.icons).toEqual([
      { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
    ]);
  });

  it('never writes an empty name, which makes the site impossible to install', () => {
    const json = JSON.parse(
      manifestJson({ appName: '   ', themeColor: '#000000', shape: 'none', tileColor: '#abcdef' }),
    ) as Record<string, unknown>;
    expect(json.name).toBe('My site');
    expect(json.short_name).toBe('My site');
  });

  it('cuts the short name between whole characters, never inside an emoji', () => {
    const family = '👩‍👩‍👧';
    const json = JSON.parse(
      manifestJson({
        appName: family.repeat(13),
        themeColor: '#000000',
        shape: 'none',
        tileColor: '#abcdef',
      }),
    ) as Record<string, unknown>;
    expect(json.short_name).toBe(family.repeat(12));
  });

  it('uses white as the manifest background when the icon is transparent', () => {
    const json = JSON.parse(
      manifestJson({ appName: 'A', themeColor: '#000000', shape: 'none', tileColor: '#abcdef' }),
    ) as Record<string, unknown>;
    expect(json.background_color).toBe('#ffffff');
  });
});

describe('downscaleSteps', () => {
  it('halves until within one and a half times the target', () => {
    expect(downscaleSteps(4000, 16)).toEqual([2000, 1000, 500, 250, 125, 63, 32]);
    expect(downscaleSteps(512, 512)).toEqual([]);
    expect(downscaleSteps(100, 400)).toEqual([]);
    expect(downscaleSteps(48, 16)).toEqual([]);
    expect(downscaleSteps(49, 16)).toEqual([25]);
  });
});
