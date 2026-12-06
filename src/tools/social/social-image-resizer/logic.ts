import { s } from './strings';

export type Size = { width: number; height: number };

export type Preset = Size & { label: string };

/** Commonly recommended sizes. Kept in one place so they are easy to revise. */
export const PRESETS = {
  'instagram-square': { label: s.instagramPostSquare, width: 1080, height: 1080 },
  'instagram-portrait': { label: s.instagramPostPortrait, width: 1080, height: 1350 },
  'instagram-story': { label: s.instagramOrTiktokStory, width: 1080, height: 1920 },
  'x-post': { label: s.xPost, width: 1600, height: 900 },
  'x-header': { label: s.xHeader, width: 1500, height: 500 },
  'facebook-post': { label: s.facebookPost, width: 1200, height: 630 },
  'facebook-cover': { label: s.facebookCover, width: 1640, height: 624 },
  'linkedin-post': { label: s.linkedinPost, width: 1200, height: 627 },
  'linkedin-banner': { label: s.linkedinProfileBanner, width: 1584, height: 396 },
  'youtube-thumbnail': { label: s.youtubeThumbnail, width: 1280, height: 720 },
  'pinterest-pin': { label: s.pinterestPin, width: 1000, height: 1500 },
  'link-preview': { label: s.linkPreviewOpenGraph, width: 1200, height: 630 },
} as const satisfies Record<string, Preset>;

export type PresetId = keyof typeof PRESETS;

export type FitMode = 'cover' | 'contain';

export type Placement = {
  fit: FitMode;
  /** 100 is the natural fit; 200 doubles it. */
  zoom: number;
  /** 0 keeps the left (or top) edge, 50 centres, 100 keeps the right (or bottom). */
  focusX: number;
  focusY: number;
};

export type DrawRect = { x: number; y: number; width: number; height: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Where to draw the source image on the target canvas.
 *
 * The image is scaled to cover or fit the frame, then by `zoom`. The focus
 * values choose which part stays visible when the image overflows the frame,
 * or where it sits when it is smaller than the frame.
 */
export function placeImage(source: Size, target: Size, placement: Placement): DrawRect {
  const scaleX = target.width / source.width;
  const scaleY = target.height / source.height;
  const base = placement.fit === 'cover' ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
  const scale = base * (clamp(placement.zoom, 10, 1000) / 100);

  const width = source.width * scale;
  const height = source.height * scale;
  // Adding 0 turns a negative zero into a plain zero.
  return {
    x: (target.width - width) * (clamp(placement.focusX, 0, 100) / 100) + 0,
    y: (target.height - height) * (clamp(placement.focusY, 0, 100) / 100) + 0,
    width,
    height,
  };
}

/** Whether the placed image leaves any of the frame uncovered. */
export function leavesGaps(rect: DrawRect, target: Size): boolean {
  const epsilon = 0.5;
  return (
    rect.x > epsilon ||
    rect.y > epsilon ||
    rect.x + rect.width < target.width - epsilon ||
    rect.y + rect.height < target.height - epsilon
  );
}

export function presetFileName(id: PresetId): string {
  const { width, height } = PRESETS[id];
  return `${id}-${width}x${height}`;
}
