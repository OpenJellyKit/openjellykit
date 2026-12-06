import { unzlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  adaptiveIconXml,
  androidColor,
  backgroundColorXml,
  contentShare,
  contentsJson,
  downscaleSteps,
  IOS_ICONS,
  iosPixels,
  masterSize,
  opaquePng,
  placePicture,
  planIcons,
  textFile,
  zipName,
} from './logic';

const options = { platforms: 'both', padding: 0, background: '#ffffff' } as const;

describe('iOS icon set', () => {
  it('lists the classic slots with the right pixel sizes', () => {
    expect(IOS_ICONS).toHaveLength(18);
    const pixels = IOS_ICONS.map(iosPixels);
    expect(pixels).toEqual([
      40, 60, 58, 87, 80, 120, 120, 180, 20, 40, 29, 58, 40, 80, 76, 152, 167, 1024,
    ]);
  });

  it('writes a Contents.json Xcode reads, every filename matching a file in the zip', () => {
    const json = JSON.parse(contentsJson()) as {
      images: { filename: string; idiom: string; scale: string; size: string }[];
      info: { author: string; version: number };
    };
    expect(json.info).toEqual({ author: 'xcode', version: 1 });
    expect(json.images[0]).toEqual({
      filename: 'icon-40.png',
      idiom: 'iphone',
      scale: '2x',
      size: '20x20',
    });
    expect(json.images.find((image) => image.scale === '2x' && image.size === '83.5x83.5')).toEqual(
      {
        filename: 'icon-167.png',
        idiom: 'ipad',
        scale: '2x',
        size: '83.5x83.5',
      },
    );
    expect(json.images.at(-1)).toMatchObject({
      idiom: 'ios-marketing',
      size: '1024x1024',
      scale: '1x',
    });
    const paths = new Set(
      planIcons({ ...options, platforms: 'ios' }).images.map((image) => image.path),
    );
    for (const image of json.images)
      expect(paths.has(`ios/AppIcon.appiconset/${image.filename}`)).toBe(true);
  });

  it('makes each pixel size once, opaque and square', () => {
    const plan = planIcons({ ...options, platforms: 'ios' });
    expect(plan.images).toHaveLength(13);
    expect(plan.images.every((image) => image.opaque && image.shape === 'square')).toBe(true);
    expect(plan.texts.map((text) => text.path)).toEqual(['ios/AppIcon.appiconset/Contents.json']);
  });
});

describe('Android icons', () => {
  const plan = planIcons({ ...options, platforms: 'android', background: '#0a7cff' });

  it('makes legacy, round and adaptive foreground icons for every density', () => {
    const sizeOf = (path: string) => plan.images.find((image) => image.path === path)?.size;
    expect(sizeOf('android/res/mipmap-mdpi/ic_launcher.png')).toBe(48);
    expect(sizeOf('android/res/mipmap-hdpi/ic_launcher.png')).toBe(72);
    expect(sizeOf('android/res/mipmap-xxxhdpi/ic_launcher_round.png')).toBe(192);
    expect(sizeOf('android/res/mipmap-mdpi/ic_launcher_foreground.png')).toBe(108);
    expect(sizeOf('android/res/mipmap-xxhdpi/ic_launcher_foreground.png')).toBe(324);
    expect(sizeOf('android/res/mipmap-xxxhdpi/ic_launcher_foreground.png')).toBe(432);
    expect(sizeOf('android/playstore-icon.png')).toBe(512);
    expect(plan.images).toHaveLength(16);
  });

  it('keeps adaptive layers transparent and inside the visible 72 dp', () => {
    const foreground = plan.images.filter((image) => image.path.endsWith('_foreground.png'));
    expect(foreground.every((image) => !image.opaque && image.content === 72 / 108)).toBe(true);
    expect(plan.images.filter((image) => image.shape === 'circle')).toHaveLength(5);
  });

  it('writes the adaptive XML and the background colour', () => {
    expect(plan.texts.map((text) => text.path)).toEqual([
      'android/res/mipmap-anydpi-v26/ic_launcher.xml',
      'android/res/mipmap-anydpi-v26/ic_launcher_round.xml',
      'android/res/values/ic_launcher_background.xml',
    ]);
    expect(adaptiveIconXml()).toContain(
      '<foreground android:drawable="@mipmap/ic_launcher_foreground"/>',
    );
    expect(backgroundColorXml('#0a7cff')).toContain(
      '<color name="ic_launcher_background">#0A7CFF</color>',
    );
  });

  it('normalises colours, falling back to white', () => {
    expect(androidColor('abcdef')).toBe('#ABCDEF');
    expect(androidColor(' #00ff00 ')).toBe('#00FF00');
    expect(androidColor('red')).toBe('#FFFFFF');
    expect(androidColor('')).toBe('#FFFFFF');
  });
});

describe('both platforms', () => {
  it('includes everything and draws the master at 1024', () => {
    const plan = planIcons(options);
    expect(plan.images).toHaveLength(29);
    expect(plan.texts).toHaveLength(4);
    expect(masterSize(plan)).toBe(1024);
    expect(masterSize(planIcons({ ...options, platforms: 'android' }))).toBe(512);
    expect(new Set(plan.images.map((image) => image.path)).size).toBe(29);
  });
});

describe('placement', () => {
  it('turns padding into a content share, clamped', () => {
    expect(contentShare(0)).toBe(1);
    expect(contentShare(10)).toBeCloseTo(0.8);
    expect(contentShare(-5)).toBe(1);
    expect(contentShare(90)).toBeCloseTo(0.2);
    expect(contentShare(Number.NaN)).toBe(1);
  });

  it('fits a wide picture whole, centred', () => {
    expect(placePicture({ width: 2000, height: 1000 }, 100, 1, 'contain')).toEqual({
      x: 0,
      y: 25,
      width: 100,
      height: 50,
    });
  });

  it('crops a tall picture to fill the square', () => {
    expect(placePicture({ width: 500, height: 1000 }, 100, 1, 'cover')).toEqual({
      x: 0,
      y: -50,
      width: 100,
      height: 200,
    });
  });

  it('respects padding', () => {
    expect(placePicture({ width: 10, height: 10 }, 100, 0.8, 'contain')).toEqual({
      x: 10,
      y: 10,
      width: 80,
      height: 80,
    });
  });
});

describe('downscaleSteps', () => {
  it('halves until within a factor of two', () => {
    expect(downscaleSteps(1024, 20)).toEqual([512, 256, 128, 64, 32, 20]);
    expect(downscaleSteps(1024, 512)).toEqual([512]);
    expect(downscaleSteps(1024, 1024)).toEqual([1024]);
  });

  it('goes straight there when enlarging', () => {
    expect(downscaleSteps(100, 1024)).toEqual([1024]);
  });

  it('copes with a huge source', () => {
    const steps = downscaleSteps(16_384, 20);
    expect(steps.at(-1)).toBe(20);
    expect(steps.length).toBeLessThan(12);
  });
});

describe('file names', () => {
  it('names the zip after the image', () => {
    expect(zipName('logo.png')).toBe('logo-app-icons.zip');
    expect(zipName('my.logo.svg')).toBe('my.logo-app-icons.zip');
    expect(zipName('.png')).toBe('app-app-icons.zip');
    expect(zipName('логотип 🚀.png')).toBe('логотип 🚀-app-icons.zip');
  });

  it('packs text files with their type', () => {
    const file = textFile({ path: 'a/Contents.json', text: '{}' });
    expect(file.name).toBe('a/Contents.json');
    expect(file.blob.type).toBe('application/json');
    expect(textFile({ path: 'b.xml', text: '' }).blob.type).toBe('application/xml');
  });
});

describe('opaquePng', () => {
  const chunks = (png: Uint8Array) => {
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    const found: { type: string; data: Uint8Array; crc: number }[] = [];
    for (let at = 8; at < png.length;) {
      const length = view.getUint32(at);
      found.push({
        type: String.fromCharCode(...png.subarray(at + 4, at + 8)),
        data: png.subarray(at + 8, at + 8 + length),
        crc: view.getUint32(at + 8 + length),
      });
      at += 12 + length;
    }
    return found;
  };

  it('writes an RGB PNG with no alpha channel, as the App Store requires', async () => {
    // An opaque red pixel and a half-transparent green one, whose alpha is dropped.
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 128]);
    const png = await opaquePng(rgba, 2, 1);
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const parts = chunks(png);
    expect(parts.map((part) => part.type)).toEqual(['IHDR', 'IDAT', 'IEND']);
    // Width 2, height 1, 8 bits, colour type 2 (truecolour without alpha).
    expect([...(parts[0]?.data ?? [])]).toEqual([0, 0, 0, 2, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
    expect([...unzlibSync(parts[1]?.data ?? new Uint8Array())]).toEqual([0, 255, 0, 0, 0, 255, 0]);
    // The CRC-32 of "IEND" is the same in every PNG.
    expect(parts[2]?.crc).toBe(0xae426082);
  });

  it('handles the largest icon quickly', async () => {
    const side = 1024;
    const png = await opaquePng(new Uint8ClampedArray(side * side * 4).fill(200), side, side);
    const raw = unzlibSync(chunks(png)[1]?.data ?? new Uint8Array());
    expect(raw.length).toBe(side * (side * 3 + 1));
  });

  it('refuses pixel data of the wrong length', async () => {
    await expect(opaquePng(new Uint8ClampedArray(4), 2, 2)).rejects.toThrow();
  });
});
