import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { FitChoice, Options, PlatformChoice } from './options';
import { s } from './strings';

/** Every short-video app is laid out for a 9:16 phone screen; this is that screen in pixels. */
export const SCREEN = { width: 1080, height: 1920 } as const;

/** Largest frame side taken, the most any browser can draw on a canvas. */
export const MAX_SIDE = 16_384;

export type Rect = { x: number; y: number; width: number; height: number };

/** How far in from each edge of the 1080 × 1920 screen the app's own interface reaches. */
export type Margins = { top: number; right: number; bottom: number; left: number };

export type Platform = Exclude<PlatformChoice, 'all'>;

/*
 * Measured from typical layouts of each app on a phone, on the 1080 × 1920 screen:
 * the top bar (tabs, search, camera), the right-hand column of like, comment and share
 * buttons, the caption, name and sound line at the bottom (with the app's own navigation
 * bar under it), and a narrow margin at the left where the caption starts. They are
 * deliberately generous: a long caption or a sponsored label reaches further.
 */
export const MARGINS: Readonly<Record<Platform, Margins>> = {
  tiktok: { top: 150, right: 150, bottom: 420, left: 60 },
  reels: { top: 220, right: 140, bottom: 480, left: 60 },
  shorts: { top: 170, right: 150, bottom: 400, left: 60 },
};

const NAMES: Record<PlatformChoice, string> = {
  all: s.nameAll,
  tiktok: s.nameTiktok,
  reels: s.nameReels,
  shorts: s.nameShorts,
};

export function platformName(platform: PlatformChoice): string {
  return NAMES[platform];
}

/** The margins for one app, or for "all" the largest of the three on every side. */
export function marginsFor(platform: PlatformChoice): Margins {
  if (platform !== 'all') return MARGINS[platform];
  const all = Object.values(MARGINS);
  return {
    top: Math.max(...all.map((m) => m.top)),
    right: Math.max(...all.map((m) => m.right)),
    bottom: Math.max(...all.map((m) => m.bottom)),
    left: Math.max(...all.map((m) => m.left)),
  };
}

/** The part of the screen no button, caption or bar covers. */
export function safeArea(platform: PlatformChoice): Rect {
  const m = marginsFor(platform);
  return {
    x: m.left,
    y: m.top,
    width: SCREEN.width - m.left - m.right,
    height: SCREEN.height - m.top - m.bottom,
  };
}

export type Zone = { id: 'top' | 'bottom' | 'left' | 'right'; rect: Rect; label: string };

/** The covered parts of the screen, as four bands around the safe area, each with its name. */
export function coveredZones(platform: PlatformChoice): Zone[] {
  const m = marginsFor(platform);
  const middle = SCREEN.height - m.top - m.bottom;
  return [
    { id: 'top', rect: { x: 0, y: 0, width: SCREEN.width, height: m.top }, label: s.zoneTop },
    {
      id: 'bottom',
      rect: { x: 0, y: SCREEN.height - m.bottom, width: SCREEN.width, height: m.bottom },
      label: s.zoneBottom,
    },
    { id: 'left', rect: { x: 0, y: m.top, width: m.left, height: middle }, label: s.zoneLeft },
    {
      id: 'right',
      rect: { x: SCREEN.width - m.right, y: m.top, width: m.right, height: middle },
      label: s.zoneRight,
    },
  ];
}

/** Refuses a frame size that is not a positive whole number of pixels within what can be drawn. */
export function checkFrameSize(width: number, height: number): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    throw new ToolError(s.badSize);
  }
  if (width > MAX_SIDE || height > MAX_SIDE) {
    throw new ToolError(s.tooLarge(Math.round(width), Math.round(height)));
  }
}

/** Where a frame sits on the 9:16 screen: its scale and its top-left corner, in screen pixels. */
export type Placement = { scale: number; x: number; y: number; width: number; height: number };

export function placeFrame(width: number, height: number, fit: FitChoice): Placement {
  checkFrameSize(width, height);
  const sx = SCREEN.width / width;
  const sy = SCREEN.height / height;
  const scale = fit === 'cover' ? Math.max(sx, sy) : Math.min(sx, sy);
  const w = width * scale;
  const h = height * scale;
  return { scale, x: (SCREEN.width - w) / 2, y: (SCREEN.height - h) / 2, width: w, height: h };
}

function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (right <= x || bottom <= y) return null;
  return { x, y, width: right - x, height: bottom - y };
}

/**
 * The safe area expressed in the pixels of the person's own frame (from its top-left corner),
 * rounded inwards so every pixel inside it is clear. Null when no part of the frame is clear.
 */
export function clearAreaInFrame(
  width: number,
  height: number,
  platform: PlatformChoice,
  fit: FitChoice,
): Rect | null {
  const place = placeFrame(width, height, fit);
  const onScreen = intersect(safeArea(platform), place);
  if (!onScreen) return null;
  const toFrameX = (x: number) => (x - place.x) / place.scale;
  const toFrameY = (y: number) => (y - place.y) / place.scale;
  // A tiny tolerance keeps exact edges (1080 → 1080) from rounding a whole pixel inwards.
  const left = Math.max(0, Math.ceil(toFrameX(onScreen.x) - 1e-6));
  const top = Math.max(0, Math.ceil(toFrameY(onScreen.y) - 1e-6));
  const right = Math.min(width, Math.floor(toFrameX(onScreen.x + onScreen.width) + 1e-6));
  const bottom = Math.min(height, Math.floor(toFrameY(onScreen.y + onScreen.height) + 1e-6));
  if (right <= left || bottom <= top) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** True when a frame is 9:16 to within one per cent. */
export function isNineBySixteen(width: number, height: number): boolean {
  const target = 9 / 16;
  return Math.abs(width / height - target) / target <= 0.01;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) [x, y] = [y, x % y];
  return x;
}

/** "9:16" when the frame reduces to small whole numbers, otherwise width to height as "0.46:1". */
export function aspectLabel(width: number, height: number): string {
  if (Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0) {
    const g = gcd(width, height);
    const a = width / g;
    const b = height / g;
    if (a <= 32 && b <= 32) return code`${a}:${b}`;
  }
  return code`${(width / height).toFixed(2)}:1`;
}

/** Seconds as m:ss.s, for the frame picker of a video. */
export function formatTime(seconds: number): string {
  const tenths = Math.max(0, Math.round((Number.isFinite(seconds) ? seconds : 0) * 10));
  const minutes = Math.floor(tenths / 600);
  const rest = (tenths % 600) / 10;
  return code`${minutes}:${rest.toFixed(1).padStart(4, '0')}`;
}

/** A sensible first frame of a video: one second in, or its middle when it is shorter than two. */
export function firstFrameTime(duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  return Math.min(1, duration / 2);
}

const VIDEO_EXTENSIONS = /\.(mp4|m4v|mov|webm|mkv|ogv|3gp|avi|mpe?g)$/i;

/** Decides by declared type, then by name, whether a file should be opened as a video. */
export function isVideoFile(name: string, type: string): boolean {
  if (type.startsWith('video/')) return true;
  if (type.startsWith('image/')) return false;
  return VIDEO_EXTENSIONS.test(name);
}

/** The written results for a frame of the given size under the chosen options. */
export function buildReadout(
  width: number,
  height: number,
  options: Pick<Options, 'platform' | 'fit'>,
): Readout {
  checkFrameSize(width, height);
  const { platform, fit } = options;
  const exact = isNineBySixteen(width, height);
  const clear = clearAreaInFrame(width, height, platform, fit);
  const sections: ReadoutSection[] = [];

  sections.push({
    kind: 'stats',
    stats: [
      { label: s.frame, value: s.size(width, height) },
      { label: s.aspect, value: aspectLabel(width, height) },
      {
        label: s.clearArea,
        value: clear ? s.size(clear.width, clear.height) : s.size(0, 0),
      },
      {
        label: s.clearShare,
        value: s.percent(clear ? (100 * clear.width * clear.height) / (width * height) : 0),
      },
    ],
  });

  if (clear) {
    sections.push({
      kind: 'rows',
      title: s.details,
      rows: [
        { label: s.clearLeft, value: s.pixels(clear.x), hint: s.positionHint },
        { label: s.clearRight, value: s.pixels(clear.x + clear.width) },
        { label: s.clearTop, value: s.pixels(clear.y) },
        { label: s.clearBottom, value: s.pixels(clear.y + clear.height) },
      ],
    });
  } else {
    sections.push({ kind: 'note', tone: 'warn', text: s.nothingClear });
  }

  if (!exact) {
    const place = placeFrame(width, height, fit);
    if (fit === 'contain') {
      const wider = width / height > 9 / 16;
      sections.push({
        kind: 'note',
        tone: 'info',
        text: s.barsNote(wider ? s.barsTopBottom : s.barsSides),
      });
    } else {
      const side = Math.max(0, Math.round((place.width - SCREEN.width) / 2 / place.scale));
      const edge = Math.max(0, Math.round((place.height - SCREEN.height) / 2 / place.scale));
      sections.push({ kind: 'note', tone: 'info', text: s.cropNote(side, edge) });
    }
  }
  sections.push({ kind: 'note', tone: 'neutral', text: s.approximate });

  return {
    summary: exact
      ? { tone: 'ok', text: s.summaryNineBySixteen(platformName(platform)) }
      : { tone: 'warn', text: s.summaryOtherShape(aspectLabel(width, height)) },
    sections,
  };
}
