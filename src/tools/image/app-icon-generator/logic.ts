import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type Size = { width: number; height: number };
export type Rect = { x: number; y: number; width: number; height: number };

/** How a picture is cut out: a full square, or a circle (Android's round launcher icon). */
export type IconShape = 'square' | 'circle';

/** One PNG to make: its path in the zip, its pixel size and how the picture sits on it. */
export type IconImage = {
  path: string;
  size: number;
  /** Share of the side the picture spans, centred (1 = edge to edge). */
  content: number;
  shape: IconShape;
  /** Fill the square with the background colour first (iOS icons must not be transparent). */
  opaque: boolean;
};

export type IconPlan = {
  images: IconImage[];
  /** Text files (Contents.json, Android XML), by path. */
  texts: { path: string; text: string }[];
};

type IosIcon = { idiom: 'iphone' | 'ipad' | 'ios-marketing'; points: number; scale: 1 | 2 | 3 };

/** Every slot of a classic AppIcon set, which every Xcode version accepts. */
export const IOS_ICONS: readonly IosIcon[] = [
  { idiom: 'iphone', points: 20, scale: 2 },
  { idiom: 'iphone', points: 20, scale: 3 },
  { idiom: 'iphone', points: 29, scale: 2 },
  { idiom: 'iphone', points: 29, scale: 3 },
  { idiom: 'iphone', points: 40, scale: 2 },
  { idiom: 'iphone', points: 40, scale: 3 },
  { idiom: 'iphone', points: 60, scale: 2 },
  { idiom: 'iphone', points: 60, scale: 3 },
  { idiom: 'ipad', points: 20, scale: 1 },
  { idiom: 'ipad', points: 20, scale: 2 },
  { idiom: 'ipad', points: 29, scale: 1 },
  { idiom: 'ipad', points: 29, scale: 2 },
  { idiom: 'ipad', points: 40, scale: 1 },
  { idiom: 'ipad', points: 40, scale: 2 },
  { idiom: 'ipad', points: 76, scale: 1 },
  { idiom: 'ipad', points: 76, scale: 2 },
  { idiom: 'ipad', points: 83.5, scale: 2 },
  { idiom: 'ios-marketing', points: 1024, scale: 1 },
];

/** Android screen densities and their scale from the 160 dpi baseline. */
export const ANDROID_DENSITIES = [
  { name: 'mdpi', scale: 1 },
  { name: 'hdpi', scale: 1.5 },
  { name: 'xhdpi', scale: 2 },
  { name: 'xxhdpi', scale: 3 },
  { name: 'xxxhdpi', scale: 4 },
] as const;

/** Legacy launcher icons are 48 dp; adaptive layers are 108 dp, of which the middle 72 dp show. */
export const LEGACY_DP = 48;
export const ADAPTIVE_DP = 108;
export const ADAPTIVE_VISIBLE_DP = 72;
export const PLAY_STORE_SIZE = 512;

const IOS_DIR = code`ios/AppIcon.appiconset`;
const RES_DIR = code`android/res`;

export const iosPixels = (icon: IosIcon) => Math.round(icon.points * icon.scale);
const iosFile = (pixels: number) => code`icon-${pixels}.png`;
const pointLabel = (points: number) => String(points);

/** The asset catalog's Contents.json for the classic icon set, in Xcode's own layout. */
export function contentsJson(): string {
  const images = IOS_ICONS.map((icon) => ({
    filename: iosFile(iosPixels(icon)),
    idiom: icon.idiom,
    scale: code`${icon.scale}x`,
    size: code`${pointLabel(icon.points)}x${pointLabel(icon.points)}`,
  }));
  return `${JSON.stringify({ images, info: { author: 'xcode', version: 1 } }, null, 2)}\n`;
}

/** `#rrggbb` as Android writes colours: upper case with a leading hash. */
export function androidColor(hex: string): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  return `#${(match?.[1] ?? 'ffffff').toUpperCase()}`;
}

export function adaptiveIconXml(): string {
  return [
    code`<?xml version="1.0" encoding="utf-8"?>`,
    code`<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">`,
    code`    <background android:drawable="@color/ic_launcher_background"/>`,
    code`    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>`,
    code`</adaptive-icon>`,
    '',
  ].join('\n');
}

export function backgroundColorXml(hex: string): string {
  return [
    code`<?xml version="1.0" encoding="utf-8"?>`,
    code`<resources>`,
    code`    <color name="ic_launcher_background">${androidColor(hex)}</color>`,
    code`</resources>`,
    '',
  ].join('\n');
}

/** Share of the icon the picture spans after the padding (a percentage per side, 0 to 40). */
export function contentShare(paddingPercent: number): number {
  const padding = Number.isFinite(paddingPercent) ? Math.min(40, Math.max(0, paddingPercent)) : 0;
  return 1 - (2 * padding) / 100;
}

/** Every file the options ask for, without drawing anything. */
export function planIcons(
  options: Pick<Options, 'platforms' | 'padding' | 'background'>,
): IconPlan {
  const content = contentShare(options.padding);
  const images: IconImage[] = [];
  const texts: IconPlan['texts'] = [];

  if (options.platforms !== 'android') {
    const sizes = [...new Set(IOS_ICONS.map(iosPixels))];
    for (const size of sizes) {
      images.push({
        path: `${IOS_DIR}/${iosFile(size)}`,
        size,
        content,
        shape: 'square',
        opaque: true,
      });
    }
    texts.push({ path: `${IOS_DIR}/${code`Contents.json`}`, text: contentsJson() });
  }

  if (options.platforms !== 'ios') {
    for (const density of ANDROID_DENSITIES) {
      const dir = `${RES_DIR}/${code`mipmap-${density.name}`}`;
      const legacy = Math.round(LEGACY_DP * density.scale);
      const layer = Math.round(ADAPTIVE_DP * density.scale);
      images.push(
        {
          path: `${dir}/${code`ic_launcher.png`}`,
          size: legacy,
          content,
          shape: 'square',
          opaque: true,
        },
        {
          path: `${dir}/${code`ic_launcher_round.png`}`,
          size: legacy,
          content,
          shape: 'circle',
          opaque: true,
        },
        {
          path: `${dir}/${code`ic_launcher_foreground.png`}`,
          size: layer,
          content: (content * ADAPTIVE_VISIBLE_DP) / ADAPTIVE_DP,
          shape: 'square',
          opaque: false,
        },
      );
    }
    images.push({
      path: code`android/playstore-icon.png`,
      size: PLAY_STORE_SIZE,
      content,
      shape: 'square',
      opaque: true,
    });
    const anydpi = `${RES_DIR}/${code`mipmap-anydpi-v26`}`;
    texts.push(
      { path: `${anydpi}/${code`ic_launcher.xml`}`, text: adaptiveIconXml() },
      { path: `${anydpi}/${code`ic_launcher_round.xml`}`, text: adaptiveIconXml() },
      {
        path: `${RES_DIR}/${code`values/ic_launcher_background.xml`}`,
        text: backgroundColorXml(options.background),
      },
    );
  }
  return { images, texts };
}

/**
 * Where to draw a picture of `source` size on a square icon `side` pixels wide, within the
 * centred square `content` of the side: whole and centred (`contain`) or filling it (`cover`).
 */
export function placePicture(
  source: Size,
  side: number,
  content: number,
  fit: Options['fit'],
): Rect {
  const box = side * content;
  const offset = (side - box) / 2;
  const ratio =
    fit === 'cover'
      ? Math.max(box / source.width, box / source.height)
      : Math.min(box / source.width, box / source.height);
  const width = source.width * ratio;
  const height = source.height * ratio;
  return { x: offset + (box - width) / 2, y: offset + (box - height) / 2, width, height };
}

/**
 * Sizes to halve through on the way from `from` down to `to` pixels: browsers resample poorly in
 * one big step, so each step is at most half the previous size.
 */
export function downscaleSteps(from: number, to: number): number[] {
  const steps: number[] = [];
  let current = from;
  while (current / 2 > to) {
    current = Math.ceil(current / 2);
    steps.push(current);
  }
  steps.push(to);
  return steps;
}

/** The size the master icon is drawn at: the largest one asked for. */
export function masterSize(plan: IconPlan): number {
  return plan.images.reduce((largest, image) => Math.max(largest, image.size), 1);
}

export function textFile(file: { path: string; text: string }): { name: string; blob: Blob } {
  const type = file.path.endsWith('.json') ? 'application/json' : 'application/xml';
  return { name: file.path, blob: new Blob([file.text], { type }) };
}

let crcTable: Uint32Array | null = null;

function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
  return chunk;
}

/**
 * A PNG with no alpha channel (colour type 2) from RGBA pixels, whose alpha is dropped. Canvas
 * encoders write RGBA even for a fully opaque picture, and App Store Connect rejects an app icon
 * that has an alpha channel at all.
 */
export async function opaquePng(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<Uint8Array> {
  if (!(width >= 1 && height >= 1) || rgba.length !== width * height * 4) {
    throw new ToolError(s.encodeFailed);
  }
  const { zlibSync } = await import('fflate');
  const stride = width * 3 + 1;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    let out = y * stride + 1;
    let at = y * width * 4;
    for (let x = 0; x < width; x += 1, at += 4) {
      raw[out++] = rgba[at] ?? 0;
      raw[out++] = rgba[at + 1] ?? 0;
      raw[out++] = rgba[at + 2] ?? 0;
    }
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 2, 0, 0, 0], 8);
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk(code`IHDR`, header),
    pngChunk(code`IDAT`, zlibSync(raw, { level: 6 })),
    pngChunk(code`IEND`, new Uint8Array()),
  ];
  const png = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
}

export function zipName(fileName: string): string {
  const stem = fileName.replace(/\.[^.]*$/, '').trim() || code`app`;
  return code`${stem}-app-icons.zip`;
}
