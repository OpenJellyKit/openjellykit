import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type Size = { width: number; height: number };
export type Rect = { x: number; y: number; width: number; height: number };
export type Circle = { x: number; y: number; r: number };

export type FrameKind = 'browser' | 'mac' | 'windows' | 'phone' | 'laptop';
export const FRAME_KINDS: readonly FrameKind[] = ['browser', 'mac', 'windows', 'phone', 'laptop'];

export type FrameOptions = {
  kind: FrameKind;
  /** Drop shadow strength, 0 (none) to 100. */
  shadow?: number;
  /** Empty space around the frame, as a percentage of the frame's width, 0 to 50. */
  padding?: number;
  /** Laptop only: how far the lid leans back, 0 to 40 degrees. 0 draws it flat, face on. */
  tilt?: number;
};

/** Window frames: browser, mac and windows. */
export type WindowParts = {
  /** Height of the title bar or toolbar above the screenshot. */
  bar: number;
  /** Size of the title or address text. */
  fontSize: number;
  /** The three circles at the left (traffic lights on mac, plain dots on browser). */
  dots: Circle[];
  /** Browser: the back, forward and reload glyphs, centred on these points; empty when too narrow. */
  nav: Circle[];
  /** Browser: the address field; null when the window is too narrow for one. */
  address: Rect | null;
  /** Mac and Windows: where the title text may go. */
  title: Rect | null;
  /** Windows: minimise, maximise and close, left to right. */
  captions: Rect[];
};

export type PhoneParts = {
  camera: Circle;
  /** Side buttons, drawn behind the body so only their outer edge shows. */
  buttons: Rect[];
};

export type LaptopParts = {
  /** The lid before any tilt, in its own coordinates (origin at its top left). */
  lid: Size;
  /** Screen inside the lid, in lid coordinates. */
  lidScreen: Rect;
  lidRadius: number;
  camera: Circle;
  /** Where the lid's bottom edge sits and how tall it looks once tilted. */
  lidX: number;
  lidY: number;
  lidHeight: number;
  /** Width of the lid's top edge as a share of its bottom edge (1 when flat). */
  topScale: number;
  /** Degrees the lid leans back. */
  tilt: number;
  /** Viewing distance used for the tilt, in layout units. */
  distance: number;
  base: Rect;
  notch: Rect;
};

export type FrameLayout = {
  kind: FrameKind;
  /** Scale of the chrome relative to a 1000-pixel-wide screenshot. */
  unit: number;
  /** The whole artwork, padding included. */
  width: number;
  height: number;
  /** The window or device outline (for a laptop, the flat lid's bounding box after tilt). */
  body: Rect;
  radius: number;
  /** Where the screenshot is drawn, exactly its own size. For a tilted laptop, before the tilt. */
  screen: Rect;
  screenRadius: number;
  /** Drop shadow, in layout units; blur 0 means none. */
  shadow: { blur: number; offsetY: number; alpha: number };
  window: WindowParts | null;
  phone: PhoneParts | null;
  laptop: LaptopParts | null;
};

export type FramePlan = {
  layout: FrameLayout;
  /** Output pixels per layout unit (1 keeps the screenshot's own resolution). */
  scale: number;
  /** Output canvas size in pixels. */
  width: number;
  height: number;
};

/** Largest canvas side every current browser draws. */
export const MAX_SIDE = 16_384;

const clamp = (value: number | undefined, min: number, max: number, fallback: number) =>
  value === undefined || !Number.isFinite(value) ? fallback : Math.min(max, Math.max(min, value));

function shadowFor(strength: number, bodySize: number): FrameLayout['shadow'] {
  if (strength <= 0) return { blur: 0, offsetY: 0, alpha: 0 };
  const share = strength / 100;
  const blur = share * 0.06 * bodySize;
  return { blur, offsetY: blur * 0.4, alpha: 0.16 + 0.3 * share };
}

/** Shared by `projectedHeight` and `lidRow`, so the two always agree. */
function tiltTrig(tiltDegrees: number) {
  const radians = (tiltDegrees * Math.PI) / 180;
  return { cos: Math.cos(radians), sin: Math.sin(radians) };
}

/**
 * Height on screen of a lid `height` tall, leaning back by `tiltDegrees` about its bottom edge,
 * seen face on from `distance` away (perspective, so the top recedes).
 */
export function projectedHeight(height: number, tiltDegrees: number, distance: number): number {
  const { cos, sin } = tiltTrig(tiltDegrees);
  return (height * cos * distance) / (distance + height * sin);
}

/**
 * For a row `y` measured down from the top of the tilted lid as drawn (0 to `projectedHeight`),
 * the matching row of the flat lid (0 at its top) and the horizontal scale of that row.
 */
export function lidRow(
  y: number,
  height: number,
  tiltDegrees: number,
  distance: number,
): { sourceY: number; scale: number } {
  const { cos, sin } = tiltTrig(tiltDegrees);
  const drawn = projectedHeight(height, tiltDegrees, distance);
  const fromBottom = Math.min(drawn, Math.max(0, drawn - y));
  const lifted = (fromBottom * distance) / (cos * distance - fromBottom * sin);
  return {
    sourceY: Math.min(height, Math.max(0, height - lifted)),
    scale: distance / (distance + lifted * sin),
  };
}

function windowLayout(kind: 'browser' | 'mac' | 'windows', width: number, unit: number) {
  const bar = (kind === 'browser' ? 52 : kind === 'mac' ? 32 : 34) * unit;
  const radius = (kind === 'windows' ? 8 : 10) * unit;
  const mid = bar / 2;
  const dots =
    kind === 'windows'
      ? []
      : [0, 1, 2].map((index) => ({ x: (20 + index * 20) * unit, y: mid, r: 6 * unit }));
  const parts: WindowParts = {
    bar,
    fontSize: (kind === 'windows' ? 12 : 13) * unit,
    dots,
    nav: [],
    address: null,
    title: null,
    captions: [],
  };
  if (kind === 'browser') {
    const end = width - 18 * unit;
    const height = 30 * unit;
    let start = 82 * unit;
    if (end - 170 * unit >= Math.max(120 * unit, width * 0.3)) {
      parts.nav = [0, 1, 2].map((index) => ({ x: (96 + index * 26) * unit, y: mid, r: 7 * unit }));
      start = 170 * unit;
    }
    if (end - start >= 40 * unit) {
      parts.address = { x: start, y: mid - height / 2, width: end - start, height };
    }
    parts.fontSize = 14 * unit;
  } else if (kind === 'mac') {
    const inset = 84 * unit;
    if (width - 2 * inset > 20 * unit) {
      parts.title = { x: inset, y: 0, width: width - 2 * inset, height: bar };
    }
  } else {
    const button = 46 * unit;
    const count = width >= 3 * button + 20 * unit ? 3 : 0;
    parts.captions = Array.from({ length: count }, (_, index) => ({
      x: width - (3 - index) * button,
      y: 0,
      width: button,
      height: bar,
    }));
    const start = 14 * unit;
    const end = width - count * button - 10 * unit;
    if (end - start > 20 * unit) parts.title = { x: start, y: 0, width: end - start, height: bar };
  }
  return { parts, radius };
}

/** Lays out a frame around a screenshot of `screen` size, in layout units (screenshot pixels). */
export function layoutFrame(screen: Size, options: FrameOptions): FrameLayout {
  const { width: W, height: H } = screen;
  if (!(W >= 1 && H >= 1) || !Number.isFinite(W) || !Number.isFinite(H)) {
    throw new ToolError(s.noScreen);
  }
  const shadowStrength = clamp(options.shadow, 0, 100, 0);
  const padding = clamp(options.padding, 0, 50, 0) / 100;
  const tilt = clamp(options.tilt, 0, 40, 0);
  const unit = Math.min(4, Math.max(0.4, W / 1000));
  const base = {
    kind: options.kind,
    unit,
    window: null,
    phone: null,
    laptop: null,
  };

  if (options.kind === 'phone') {
    const short = Math.min(W, H);
    const portrait = H >= W;
    const bezel = Math.max(4, 0.045 * short);
    const depth = Math.max(2, 0.01 * short);
    const bodyW = W + 2 * bezel;
    const bodyH = H + 2 * bezel;
    const radius = Math.min(0.14 * (short + 2 * bezel), Math.min(bodyW, bodyH) / 2);
    const margin = padding * (bodyW + 2 * depth);
    const body = { x: margin + depth, y: margin + depth, width: bodyW, height: bodyH };
    const screenRect = { x: body.x + bezel, y: body.y + bezel, width: W, height: H };
    const cameraR = Math.max(2, 0.018 * short);
    const cameraInset = Math.max(cameraR * 2, 0.035 * short);
    const camera = portrait
      ? { x: screenRect.x + W / 2, y: screenRect.y + cameraInset, r: cameraR }
      : { x: screenRect.x + cameraInset, y: screenRect.y + H / 2, r: cameraR };
    const long = portrait ? bodyH : bodyW;
    const along = (start: number, length: number) => ({
      start: start * long,
      length: length * long,
    });
    // Power on one long edge, two volume keys on the other, as on most phones.
    const keys = [
      { edge: 'b', ...along(0.24, 0.11) },
      { edge: 'a', ...along(0.2, 0.07) },
      { edge: 'a', ...along(0.3, 0.07) },
    ];
    const buttons = keys.map(({ edge, start, length }) =>
      portrait
        ? {
            x: edge === 'a' ? body.x - depth : body.x + bodyW - depth,
            y: body.y + start,
            width: depth * 2,
            height: length,
          }
        : {
            x: body.x + start,
            y: edge === 'a' ? body.y - depth : body.y + bodyH - depth,
            width: length,
            height: depth * 2,
          },
    );
    return {
      ...base,
      width: bodyW + 2 * depth + 2 * margin,
      height: bodyH + 2 * depth + 2 * margin,
      body,
      radius,
      screen: screenRect,
      screenRadius: Math.max(0, radius - bezel),
      shadow: shadowFor(shadowStrength, Math.max(bodyW, bodyH)),
      phone: { camera, buttons },
    };
  }

  if (options.kind === 'laptop') {
    const bezel = Math.max(4, 0.03 * W);
    const chin = Math.max(6, 0.05 * W);
    const lidW = W + 2 * bezel;
    const lidH = H + bezel + chin;
    const baseW = lidW * 1.14;
    const baseH = Math.max(6, 0.028 * lidW);
    const distance = 2.2 * lidW;
    const drawnLid = projectedHeight(lidH, tilt, distance);
    const topScale = tilt > 0 ? lidRow(0, lidH, tilt, distance).scale : 1;
    const margin = padding * baseW;
    const lidX = margin + (baseW - lidW) / 2;
    const lidY = margin;
    const lidScreen = { x: bezel, y: bezel, width: W, height: H };
    const baseRect = { x: margin, y: lidY + drawnLid, width: baseW, height: baseH };
    const notchW = 0.12 * lidW;
    return {
      ...base,
      width: baseW + 2 * margin,
      height: drawnLid + baseH + 2 * margin,
      body: { x: lidX, y: lidY, width: lidW, height: drawnLid },
      radius: 0.025 * lidW,
      screen: { x: lidX + lidScreen.x, y: lidY + lidScreen.y, width: W, height: H },
      screenRadius: 0,
      shadow: shadowFor(shadowStrength, baseW),
      laptop: {
        lid: { width: lidW, height: lidH },
        lidScreen,
        lidRadius: 0.025 * lidW,
        camera: { x: lidW / 2, y: bezel / 2, r: Math.max(1.5, 0.12 * bezel) },
        lidX,
        lidY,
        lidHeight: drawnLid,
        topScale,
        tilt,
        distance,
        base: baseRect,
        notch: {
          x: baseRect.x + (baseW - notchW) / 2,
          y: baseRect.y,
          width: notchW,
          height: baseH * 0.35,
        },
      },
    };
  }

  const { parts, radius } = windowLayout(options.kind, W, unit);
  const bodyH = H + parts.bar;
  const margin = padding * W;
  const body = { x: margin, y: margin, width: W, height: bodyH };
  const shift = (rect: Rect): Rect => ({ ...rect, x: rect.x + margin, y: rect.y + margin });
  const shiftCircle = (circle: Circle): Circle => ({
    ...circle,
    x: circle.x + margin,
    y: circle.y + margin,
  });
  return {
    ...base,
    width: W + 2 * margin,
    height: bodyH + 2 * margin,
    body,
    radius,
    screen: { x: margin, y: margin + parts.bar, width: W, height: H },
    screenRadius: radius,
    shadow: shadowFor(shadowStrength, Math.max(W, bodyH)),
    window: {
      ...parts,
      dots: parts.dots.map(shiftCircle),
      nav: parts.nav.map(shiftCircle),
      address: parts.address && shift(parts.address),
      title: parts.title && shift(parts.title),
      captions: parts.captions.map(shift),
    },
  };
}

/**
 * Lays out the frame and chooses the output scale: the screenshot keeps its own resolution unless
 * the whole picture would pass `maxPixels` or 16,384 pixels a side, in which case everything is
 * scaled down together.
 */
export function planFrame(screen: Size, options: FrameOptions, maxPixels: number): FramePlan {
  const layout = layoutFrame(screen, options);
  const area = layout.width * layout.height;
  // A tilted lid is first drawn flat at full height on its own canvas, which must fit too
  // (+1 allows for that canvas's rounding up).
  const lid = layout.laptop && layout.laptop.topScale < 1 ? layout.laptop.lid : null;
  const lidLimits = lid
    ? [
        MAX_SIDE / (lid.width + 1),
        MAX_SIDE / (lid.height + 1),
        Math.sqrt(Math.max(1, maxPixels) / ((lid.width + 1) * (lid.height + 1))),
      ]
    : [];
  const scale = Math.min(
    1,
    MAX_SIDE / layout.width,
    MAX_SIDE / layout.height,
    Math.sqrt(Math.max(1, maxPixels) / area),
    ...lidLimits,
  );
  const width = Math.max(1, Math.floor(layout.width * scale));
  const height = Math.max(1, Math.floor(layout.height * scale));
  if (width * height > maxPixels && maxPixels >= 1) throw new ToolError(s.tooLarge);
  return { layout, scale, width, height };
}
