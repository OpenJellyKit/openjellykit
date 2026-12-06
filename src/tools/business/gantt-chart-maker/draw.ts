import { FONT_FAMILY, type Chart } from './logic';

/** Draws a laid-out chart onto a canvas the size of the chart. */
export function drawChart(context: CanvasRenderingContext2D, chart: Chart): void {
  context.textBaseline = 'middle';
  for (const shape of chart.shapes) {
    switch (shape.kind) {
      case 'rect':
        context.fillStyle = shape.fill;
        context.beginPath();
        if (shape.radius && typeof context.roundRect === 'function') {
          context.roundRect(shape.x, shape.y, shape.width, shape.height, shape.radius);
        } else {
          context.rect(shape.x, shape.y, shape.width, shape.height);
        }
        context.fill();
        break;
      case 'line':
        context.strokeStyle = shape.stroke;
        context.lineWidth = 1;
        context.beginPath();
        // Half-pixel offsets keep one-pixel lines sharp.
        context.moveTo(Math.round(shape.x1) + 0.5, Math.round(shape.y1) + 0.5);
        context.lineTo(Math.round(shape.x2) + 0.5, Math.round(shape.y2) + 0.5);
        context.stroke();
        break;
      case 'path': {
        context.strokeStyle = shape.stroke;
        context.lineWidth = 1.25;
        context.beginPath();
        shape.points.forEach(([x, y], index) => {
          if (index === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        });
        context.stroke();
        break;
      }
      case 'polygon': {
        context.fillStyle = shape.fill;
        context.beginPath();
        shape.points.forEach(([x, y], index) => {
          if (index === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        });
        context.closePath();
        context.fill();
        break;
      }
      case 'text':
        context.fillStyle = shape.fill;
        context.font = `${shape.weight === 'bold' ? 'bold ' : ''}${shape.size}px ${FONT_FAMILY}`;
        context.textAlign = shape.anchor === 'middle' ? 'center' : (shape.anchor ?? 'start');
        context.fillText(shape.text, shape.x, shape.y);
        break;
    }
  }
}
