/*
 * Draws the marks: hidden areas, boxes, arrows and step badges. Part of the annotation code that
 * is loaded when someone starts to annotate (see annotate.ts); draw.ts calls it through
 * `MarksPainter`.
 */

import { code } from '@/lib/strings';
import {
  SHADOW_TINT,
  traceRoundRect,
  type Context2D,
  type MakeCanvas,
  type MarksPainter,
  type Scene,
} from './draw';
import { inkOn, withAlpha, type Mark, type Rect } from './logic';
import { arrowOutline, badgeNumber, redactionGrid } from './marks';

const FONT_STACK = code`system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
const SOLID_COVER = '#16181d';

/** Hides one area of the screenshot. Called with the origin at the screenshot's top left. */
function paintRedaction(context: Context2D, rect: Rect, scene: Scene, makeCanvas: MakeCanvas) {
  if (scene.redact === 'solid') {
    context.fillStyle = SOLID_COVER;
    context.fillRect(rect.x, rect.y, rect.width, rect.height);
    return;
  }
  const { screen, layout, metrics } = scene;
  const grid = redactionGrid(rect, scene.redact === 'blur' ? metrics.block * 1.5 : metrics.block);
  const small = makeCanvas(grid.columns, grid.rows);
  try {
    const shrink = small.getContext('2d') as Context2D | null;
    if (!shrink) {
      // No second canvas to average on: cover the area, never leave it readable.
      context.fillStyle = SOLID_COVER;
      context.fillRect(rect.x, rect.y, rect.width, rect.height);
      return;
    }
    const fx = screen.width / layout.screen.width;
    const fy = screen.height / layout.screen.height;
    shrink.imageSmoothingEnabled = true;
    shrink.imageSmoothingQuality = 'high';
    // An area with see-through pixels is averaged over white, so nothing shows between squares.
    shrink.fillStyle = '#ffffff';
    shrink.fillRect(0, 0, grid.columns, grid.rows);
    shrink.drawImage(
      screen.image,
      rect.x * fx,
      rect.y * fy,
      Math.max(1, rect.width * fx),
      Math.max(1, rect.height * fy),
      0,
      0,
      grid.columns,
      grid.rows,
    );
    context.save();
    context.beginPath();
    context.rect(rect.x, rect.y, rect.width, rect.height);
    context.clip();
    context.imageSmoothingEnabled = scene.redact === 'blur';
    if (scene.redact === 'blur') context.imageSmoothingQuality = 'high';
    context.drawImage(
      small,
      0,
      0,
      grid.columns,
      grid.rows,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
    );
    context.restore();
  } finally {
    small.width = 1;
    small.height = 1;
  }
}

function paintMark(context: Context2D, mark: Mark, scene: Scene, scale: number) {
  const { metrics, layout } = scene;
  if (mark.kind === 'redact') return;
  context.save();
  // A soft edge of shade, so a mark holds on a picture of its own color.
  context.shadowColor = withAlpha(SHADOW_TINT, 0.3);
  context.shadowBlur = 5 * layout.unit * scale;
  context.shadowOffsetY = 1.5 * layout.unit * scale;
  if (mark.kind === 'box') {
    context.lineWidth = metrics.stroke;
    context.strokeStyle = mark.color;
    traceRoundRect(context, mark.rect, metrics.boxRadius);
    context.stroke();
  } else if (mark.kind === 'arrow') {
    const outline = arrowOutline(mark.from, mark.to, metrics);
    const [first, ...rest] = outline;
    if (first) {
      context.beginPath();
      context.moveTo(first.x, first.y);
      for (const point of rest) context.lineTo(point.x, point.y);
      context.closePath();
      context.fillStyle = mark.color;
      context.lineJoin = 'round';
      context.lineWidth = metrics.shaft * 0.35;
      context.strokeStyle = mark.color;
      context.fill();
      context.shadowColor = 'transparent';
      // Rounds the corners of the head and the tail.
      context.stroke();
    }
  } else {
    const radius = metrics.badge;
    context.beginPath();
    context.arc(mark.at.x, mark.at.y, radius, 0, Math.PI * 2);
    context.fillStyle = mark.color;
    context.fill();
    context.shadowColor = 'transparent';
    const ink = inkOn(mark.color);
    context.lineWidth = Math.max(1, radius * 0.12);
    context.strokeStyle = withAlpha(ink, 0.9);
    context.beginPath();
    context.arc(mark.at.x, mark.at.y, radius - context.lineWidth / 2, 0, Math.PI * 2);
    context.stroke();
    const label = String(badgeNumber(scene.marks, mark.id));
    const size = radius * (label.length > 1 ? 0.95 : 1.15);
    context.font = code`700 ${size}px ${FONT_STACK}`;
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    context.fillStyle = ink;
    // Centred on the digits themselves: "middle" sits at a different height in each browser.
    const measured = context.measureText(label);
    const rise = measured.actualBoundingBoxAscent;
    const drop = measured.actualBoundingBoxDescent;
    const lift = Number.isFinite(rise) && Number.isFinite(drop) ? (rise - drop) / 2 : size * 0.36;
    context.fillText(label, mark.at.x, mark.at.y + lift);
  }
  context.restore();
}

export const painter: MarksPainter = {
  hide(context, scene, makeCanvas) {
    for (const mark of scene.marks) {
      if (mark.kind === 'redact') paintRedaction(context, mark.rect, scene, makeCanvas);
    }
  },
  callouts(context, scene, scale) {
    for (const mark of scene.marks) paintMark(context, mark, scene, scale);
  },
};
