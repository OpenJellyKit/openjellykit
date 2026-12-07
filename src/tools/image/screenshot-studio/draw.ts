/*
 * Draws the studio's picture on a 2D canvas from the layout in logic.ts. The stage and the saved
 * file both call `drawStudio`, with nothing different between them but the scale, so what is
 * seen is what is saved.
 */

import {
  barParts,
  gradientLine,
  withAlpha,
  type Backdrop,
  type BarStyle,
  type Layout,
  type Marks,
  type Metrics,
  type Rect,
} from './logic';

export type RedactStyle = 'pixelate' | 'blur' | 'solid';

/** The screenshot as something a canvas can draw, with the pixel size it has in that form. */
export type ScreenImage = { image: CanvasImageSource; width: number; height: number };

export type Scene = {
  layout: Layout;
  backdrop: Backdrop;
  bar: BarStyle;
  redact: RedactStyle;
  marks: Marks;
  metrics: Metrics;
  screen: ScreenImage;
  /** Painted under everything, for a format that has no transparency. */
  flatten: string | null;
};

export type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Scratch = HTMLCanvasElement | OffscreenCanvas;

/**
 * What draws the marks. It lives with the rest of the annotation code, which is loaded when
 * someone starts to annotate: until then there are no marks, and nothing here to draw them with.
 */
export type MarksPainter = {
  /** The hidden areas. Called clipped to the screenshot, with the origin at its top left. */
  hide: (context: Context2D, scene: Scene, makeCanvas: MakeCanvas) => void;
  /** Boxes, arrows and badges. Called unclipped, with the origin at the screenshot's top left. */
  callouts: (context: Context2D, scene: Scene, scale: number) => void;
};

export type MakeCanvas = (width: number, height: number) => Scratch;

/** A rounded rectangle as a new path, from arcs: older Safari has no `roundRect`. */
export function traceRoundRect(context: Context2D, rect: Rect, radius: number): void {
  const r = Math.max(0, Math.min(radius, rect.width / 2, rect.height / 2));
  const { x, y, width, height } = rect;
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

export const SHADOW_TINT = '#0b1220';

const BAR_LOOK = {
  light: { fill: '#f3f4f6', dot: '#cdd2d9', pill: '#e3e6eb', line: 'rgba(12, 18, 32, 0.1)' },
  dark: { fill: '#272b33', dot: '#4d535f', pill: '#363b45', line: 'rgba(255, 255, 255, 0.08)' },
} as const;

function paintBackdrop(context: Context2D, backdrop: Backdrop, layout: Layout) {
  const { width, height } = layout.canvas;
  if (backdrop.kind === 'none') return;
  if (backdrop.kind === 'solid') {
    context.fillStyle = backdrop.color;
    context.fillRect(0, 0, width, height);
    return;
  }
  const line = gradientLine(backdrop.angle, layout.canvas);
  const fill = context.createLinearGradient(line.from.x, line.from.y, line.to.x, line.to.y);
  const last = Math.max(1, backdrop.colors.length - 1);
  backdrop.colors.forEach((color, index) => fill.addColorStop(index / last, color));
  context.fillStyle = fill;
  context.fillRect(0, 0, width, height);
  // Soft spots of color over the gradient: what makes it read as light, not as a ramp.
  const reach = Math.max(width, height);
  for (const spot of backdrop.glows) {
    const x = spot.x * width;
    const y = spot.y * height;
    const glow = context.createRadialGradient(x, y, 0, x, y, spot.radius * reach);
    glow.addColorStop(0, withAlpha(spot.color, spot.alpha));
    glow.addColorStop(1, withAlpha(spot.color, 0));
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);
  }
}

/** The shadow alone: the shape that casts it is cut away, so a translucent mat stays clear. */
function paintShadow(context: Context2D, layout: Layout, scaleX: number, scaleY: number) {
  if (layout.shadow.length === 0) return;
  context.save();
  // The frame and the whole picture as one path: the even-odd rule leaves everything but the
  // frame, rounded corners and all.
  traceRoundRect(context, layout.frame, layout.frameRadius);
  context.rect(0, 0, layout.canvas.width, layout.canvas.height);
  context.clip('evenodd');
  for (const layer of layout.shadow) {
    // Shadows are measured in canvas pixels, whatever the transform says.
    context.shadowColor = withAlpha(SHADOW_TINT, layer.alpha);
    context.shadowBlur = layer.blur * scaleX;
    context.shadowOffsetX = 0;
    context.shadowOffsetY = layer.offsetY * scaleY;
    context.fillStyle = SHADOW_TINT;
    traceRoundRect(context, layout.frame, layout.frameRadius);
    context.fill();
  }
  context.restore();
}

function paintMat(context: Context2D, layout: Layout) {
  if (layout.frame.width === layout.card.width) return;
  context.save();
  traceRoundRect(context, layout.frame, layout.frameRadius);
  context.fillStyle = 'rgba(255, 255, 255, 0.26)';
  context.fill();
  const hair = Math.max(1, layout.unit);
  context.lineWidth = hair;
  context.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  traceRoundRect(
    context,
    {
      x: layout.frame.x + hair / 2,
      y: layout.frame.y + hair / 2,
      width: layout.frame.width - hair,
      height: layout.frame.height - hair,
    },
    Math.max(0, layout.frameRadius - hair / 2),
  );
  context.stroke();
  context.restore();
}

function paintBar(context: Context2D, bar: Rect, style: 'light' | 'dark', unit: number) {
  const look = BAR_LOOK[style];
  context.fillStyle = look.fill;
  context.fillRect(bar.x, bar.y, bar.width, bar.height);
  const parts = barParts(bar, unit);
  context.fillStyle = look.dot;
  for (const dot of parts.dots) {
    context.beginPath();
    context.arc(dot.x, dot.y, parts.radius, 0, Math.PI * 2);
    context.fill();
  }
  if (parts.pill.width > 0) {
    context.fillStyle = look.pill;
    traceRoundRect(context, parts.pill, parts.pill.height / 2);
    context.fill();
  }
  const hair = Math.max(1, unit);
  context.fillStyle = look.line;
  context.fillRect(bar.x, bar.y + bar.height - hair, bar.width, hair);
}

/** A canvas of the page's own, for the small pieces a drawing needs along the way. */
export function scratchCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Draws the whole picture at `scaleX` by `scaleY` canvas pixels per layout unit. `painter` draws
 * the marks; it may be absent while there are none.
 */
export function drawStudio(
  context: Context2D,
  scene: Scene,
  scaleX: number,
  scaleY: number,
  painter: MarksPainter | null,
): void {
  const { layout, screen } = scene;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';

  if (scene.flatten) {
    context.fillStyle = scene.flatten;
    context.fillRect(0, 0, layout.canvas.width, layout.canvas.height);
  }
  paintBackdrop(context, scene.backdrop, layout);
  paintShadow(context, layout, scaleX, scaleY);
  paintMat(context, layout);

  context.save();
  traceRoundRect(context, layout.card, layout.cardRadius);
  context.clip();
  if (layout.bar && scene.bar !== 'none') paintBar(context, layout.bar, scene.bar, layout.unit);
  context.drawImage(
    screen.image,
    0,
    0,
    screen.width,
    screen.height,
    layout.screen.x,
    layout.screen.y,
    layout.screen.width,
    layout.screen.height,
  );
  if (painter && scene.marks.length > 0) {
    context.translate(layout.screen.x, layout.screen.y);
    painter.hide(context, scene, scratchCanvas);
  }
  context.restore();

  if (painter && scene.marks.length > 0) {
    // Callouts sit on top and may reach past the screenshot's edge.
    context.save();
    context.translate(layout.screen.x, layout.screen.y);
    painter.callouts(context, scene, scaleX);
    context.restore();
  }
  context.setTransform(1, 0, 0, 1, 0, 0);
}
