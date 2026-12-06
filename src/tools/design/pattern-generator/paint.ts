import type { TileShape } from '@/engines/tile-pattern';
import type { TileDrawing } from './logic';

function paintShape(context: CanvasRenderingContext2D, shape: TileShape): void {
  switch (shape.type) {
    case 'rect':
      context.fillRect(shape.x, shape.y, shape.width, shape.height);
      return;
    case 'circle':
      context.beginPath();
      context.arc(shape.cx, shape.cy, shape.r, 0, Math.PI * 2);
      context.fill();
      return;
    case 'polygon':
      context.beginPath();
      shape.points.forEach(([x, y], index) => {
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.closePath();
      context.fill();
      return;
    case 'wave':
      context.lineWidth = shape.width;
      context.lineCap = 'butt';
      context.stroke(new Path2D(shape.d));
      return;
  }
}

/** Paints the tiles one by one, each clipped to its square, so shapes that cross an edge wrap. */
export function paintTiles(context: CanvasRenderingContext2D, plan: TileDrawing): void {
  const edge = plan.tile * plan.count;
  if (plan.background !== null) {
    context.fillStyle = plan.background;
    context.fillRect(0, 0, edge, edge);
  }
  context.fillStyle = plan.foreground;
  context.strokeStyle = plan.foreground;
  for (let row = 0; row < plan.count; row += 1)
    for (let column = 0; column < plan.count; column += 1) {
      context.save();
      context.translate(column * plan.tile, row * plan.tile);
      context.beginPath();
      context.rect(0, 0, plan.tile, plan.tile);
      context.clip();
      for (const shape of plan.shapes) paintShape(context, shape);
      context.restore();
    }
}
