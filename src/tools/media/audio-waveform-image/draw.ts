import type { Geometry } from './logic';

type Context2d = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Paints the geometry exactly as the SVG describes it. */
export function drawGeometry(context: Context2d, geometry: Geometry): void {
  context.clearRect(0, 0, geometry.width, geometry.height);
  if (geometry.background) {
    context.fillStyle = geometry.background;
    context.fillRect(0, 0, geometry.width, geometry.height);
  }
  context.fillStyle = geometry.color;
  context.beginPath();
  if (geometry.outline.length > 0) {
    geometry.outline.forEach(([x, y], index) =>
      index === 0 ? context.moveTo(x, y) : context.lineTo(x, y),
    );
    context.closePath();
  } else {
    for (const bar of geometry.bars) {
      const radius = Math.min(geometry.radius, bar.height / 2, bar.width / 2);
      if (radius <= 0) {
        context.rect(bar.x, bar.y, bar.width, bar.height);
        continue;
      }
      // Drawn with arcs rather than roundRect, which older Safari and Firefox lack.
      const right = bar.x + bar.width;
      const bottom = bar.y + bar.height;
      context.moveTo(bar.x + radius, bar.y);
      context.arcTo(right, bar.y, right, bottom, radius);
      context.arcTo(right, bottom, bar.x, bottom, radius);
      context.arcTo(bar.x, bottom, bar.x, bar.y, radius);
      context.arcTo(bar.x, bar.y, right, bar.y, radius);
      context.closePath();
    }
  }
  context.fill();
}
