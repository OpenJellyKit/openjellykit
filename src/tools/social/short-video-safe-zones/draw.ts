import { code } from '@/lib/strings';
import { SCREEN, coveredZones, placeFrame, safeArea, type Rect } from './logic';
import type { Options } from './options';
import { s } from './strings';

/** Something that can be drawn, with its natural size: a decoded picture or a paused video. */
export type FrameSource = { image: CanvasImageSource; width: number; height: number };

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const FONT = code`system-ui, -apple-system, 'Segoe UI', sans-serif`;
const font = (weight: number, px: number) => code`${weight} ${px}px ${FONT}`;

/**
 * Writes a label so it reads on any picture: white with a dark edge. Vertical strips get the
 * label turned a quarter, so a narrow column of buttons can still be named.
 */
function drawLabel(context: Context, text: string, rect: Rect): void {
  const vertical = rect.height > rect.width * 2;
  const room = (vertical ? rect.height : rect.width) - 24;
  const across = (vertical ? rect.width : rect.height) - 12;
  let px = Math.min(36, across * 0.6);
  context.font = font(600, px);
  while (px > 16 && context.measureText(text).width > room) {
    px -= 2;
    context.font = font(600, px);
  }
  if (px < 16 || across < 16 || context.measureText(text).width > room) return;

  context.save();
  context.translate(rect.x + rect.width / 2, rect.y + rect.height / 2);
  if (vertical) context.rotate(-Math.PI / 2);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineJoin = 'round';
  context.lineWidth = Math.max(3, px / 6);
  context.strokeStyle = 'rgba(0, 0, 0, 0.85)';
  context.fillStyle = '#ffffff';
  context.strokeText(text, 0, 0);
  context.fillText(text, 0, 0);
  context.restore();
}

/** Draws the frame on the 9:16 screen, shades what the app covers and outlines what it leaves. */
export function drawSafeZones(
  context: Context,
  frame: FrameSource,
  options: Pick<Options, 'platform' | 'fit' | 'labels' | 'shade'>,
): void {
  const place = placeFrame(frame.width, frame.height, options.fit);
  context.save();
  context.fillStyle = '#000000';
  context.fillRect(0, 0, SCREEN.width, SCREEN.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(frame.image, place.x, place.y, place.width, place.height);

  const zones = coveredZones(options.platform);
  const alpha = Math.min(90, Math.max(0, options.shade)) / 100;
  context.fillStyle = code`rgba(0, 0, 0, ${alpha})`;
  for (const zone of zones) {
    context.fillRect(zone.rect.x, zone.rect.y, zone.rect.width, zone.rect.height);
  }

  // A dark line under a dashed white one stays visible on light and dark pictures alike.
  const safe = safeArea(options.platform);
  context.lineWidth = 8;
  context.strokeStyle = 'rgba(0, 0, 0, 0.7)';
  context.strokeRect(safe.x, safe.y, safe.width, safe.height);
  context.lineWidth = 4;
  context.setLineDash([24, 14]);
  context.strokeStyle = '#ffffff';
  context.strokeRect(safe.x, safe.y, safe.width, safe.height);
  context.setLineDash([]);

  if (options.labels) {
    for (const zone of zones) drawLabel(context, zone.label, zone.rect);
    drawLabel(context, s.zoneClear, { x: safe.x, y: safe.y + 8, width: safe.width, height: 64 });
  }
  context.restore();
}

/** A made-up frame for trying the tool: a headline too near the top and a line under the caption. */
export function drawSample(context: Context): void {
  const { width, height } = SCREEN;
  const gradient = context.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, '#134e4a');
  gradient.addColorStop(0.55, '#1e3a8a');
  gradient.addColorStop(1, '#581c87');
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  context.fillStyle = 'rgba(255, 255, 255, 0.08)';
  for (const [x, y, r] of [
    [880, 520, 260],
    [180, 1180, 340],
    [760, 1560, 200],
  ] as const) {
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }

  context.fillStyle = '#ffffff';
  context.textAlign = 'center';
  context.textBaseline = 'top';
  context.font = font(800, 96);
  s.sampleHeadline.split('\n').forEach((line, index) => {
    context.fillText(line, width / 2, 110 + index * 112);
  });
  context.font = font(700, 64);
  context.fillText(s.sampleFooter, width / 2, 1640);
}
