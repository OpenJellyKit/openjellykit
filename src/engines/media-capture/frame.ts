import { context2d, createCanvas, type CanvasLike } from '@/lib/files';

/**
 * The most pixels a canvas may hold on an iPhone or iPad. Beyond it Safari
 * hands back a blank canvas without an error.
 */
export const MAX_FRAME_PIXELS = 16_777_216;

/** The longest side any browser will draw a canvas at. */
export const MAX_FRAME_SIDE = 16_384;

/**
 * The size to draw a video frame at: its own size, or scaled down evenly so
 * it fits within `maxPixels` and MAX_FRAME_SIDE. Zero or invalid sizes come back as 0 × 0.
 */
export function fitFrame(
  width: number,
  height: number,
  maxPixels = MAX_FRAME_PIXELS,
): { width: number; height: number; scaled: boolean } {
  if (!(width > 0) || !(height > 0) || !Number.isFinite(width) || !Number.isFinite(height)) {
    return { width: 0, height: 0, scaled: false };
  }
  const w = Math.round(width);
  const h = Math.round(height);
  const factor = Math.min(
    1,
    Math.sqrt(maxPixels / (w * h)),
    MAX_FRAME_SIDE / w,
    MAX_FRAME_SIDE / h,
  );
  if (factor === 1) return { width: w, height: h, scaled: false };
  // Floor, so rounding can never take the area back over the limit.
  return {
    width: Math.max(1, Math.floor(w * factor)),
    height: Math.max(1, Math.floor(h * factor)),
    scaled: true,
  };
}

/** Something with a current frame and its real size: a playing <video>. */
export type FrameSource = CanvasImageSource & { videoWidth: number; videoHeight: number };

/**
 * Draws the current frame of a video at the camera's real resolution (not the
 * size it is shown at), flipped left to right if `mirror` is set. Null when
 * the video has no frame yet.
 */
export function grabFrame(video: FrameSource, { mirror = false } = {}): CanvasLike | null {
  const { width, height } = fitFrame(video.videoWidth, video.videoHeight);
  if (width === 0) return null;
  const canvas = createCanvas(width, height);
  const context = context2d(canvas);
  if (mirror) {
    context.translate(width, 0);
    context.scale(-1, 1);
  }
  context.drawImage(video, 0, 0, width, height);
  return canvas;
}
