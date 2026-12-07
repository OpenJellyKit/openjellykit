'use client';

import { decodeBitmap } from '@/engines/image-canvas';
import { VisualShell } from '@/shells';
import { buildCss, clipPathValue, outline, previewSize, type Outline } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const SHAPES: Record<Options['shape'], string> = {
  polygon: s.polygon,
  circle: s.circle,
  ellipse: s.ellipse,
  inset: s.inset,
};

function trace(context: CanvasRenderingContext2D, shape: Outline) {
  context.beginPath();
  if (shape.kind === 'polygon') {
    shape.points.forEach(([x, y], index) =>
      index === 0 ? context.moveTo(x, y) : context.lineTo(x, y),
    );
    context.closePath();
  } else if (shape.kind === 'ellipse') {
    context.ellipse(
      shape.cx,
      shape.cy,
      Math.max(0, shape.rx),
      Math.max(0, shape.ry),
      0,
      0,
      Math.PI * 2,
    );
  } else if (shape.radius > 0) {
    // Drawn with arcTo rather than roundRect, which older Safari and Firefox lack.
    const { x, y, width, height, radius: r } = shape;
    context.moveTo(x + r, y);
    context.arcTo(x + width, y, x + width, y + height, r);
    context.arcTo(x + width, y + height, x, y + height, r);
    context.arcTo(x, y + height, x, y, r);
    context.arcTo(x, y, x + width, y, r);
    context.closePath();
  } else {
    context.rect(shape.x, shape.y, shape.width, shape.height);
  }
}

/** The stand-in picture: a gradient with a grid, so the cut is easy to judge. */
function drawSample(context: CanvasRenderingContext2D, width: number, height: number) {
  const gradient = context.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, '#0e7490');
  gradient.addColorStop(0.5, '#7c3aed');
  gradient.addColorStop(1, '#f97316');
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
  context.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  context.lineWidth = 1;
  for (let step = 1; step < 10; step += 1) {
    context.beginPath();
    context.moveTo((width * step) / 10, 0);
    context.lineTo((width * step) / 10, height);
    context.moveTo(0, (height * step) / 10);
    context.lineTo(width, (height * step) / 10);
    context.stroke();
  }
}

function drawGuides(
  context: CanvasRenderingContext2D,
  shape: Outline,
  width: number,
  height: number,
) {
  const unit = Math.max(1, Math.min(width, height) / 300);
  context.save();
  context.lineWidth = 2 * unit;
  context.setLineDash([6 * unit, 4 * unit]);
  context.strokeStyle = '#ffffff';
  trace(context, shape);
  context.stroke();
  context.setLineDash([]);
  if (shape.kind === 'polygon') {
    context.font = `bold ${Math.round(11 * unit)}px system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    shape.points.forEach(([x, y], index) => {
      context.beginPath();
      context.arc(x, y, 9 * unit, 0, Math.PI * 2);
      context.fillStyle = '#111827';
      context.fill();
      context.strokeStyle = '#ffffff';
      context.stroke();
      context.fillStyle = '#ffffff';
      context.fillText(String(index + 1), x, y);
    });
  }
  context.restore();
}

export default function ClipPathMaker() {
  return (
    <VisualShell
      fields={fields}
      source={{ decode: decodeBitmap, required: false, title: s.chooseImage, hint: s.imageHint }}
      canvas={{
        size: (_values, source) => previewSize(source),
        filename: 'clipped',
        formats: ['png', 'webp'],
        alt: (values) => s.alt(SHAPES[values.shape].toLowerCase()),
        draw: (context, values, { width, height, source }) => {
          // Computed first: a bad point list throws here and the shell shows the message.
          const shape = outline(values, width, height);
          const paint = () => {
            if (source) {
              context.imageSmoothingEnabled = true;
              context.imageSmoothingQuality = 'high';
              context.drawImage(source, 0, 0, width, height);
            } else {
              drawSample(context, width, height);
            }
          };
          if (values.outside === 'dimmed') {
            context.save();
            context.globalAlpha = 0.2;
            paint();
            context.restore();
          }
          context.save();
          trace(context, shape);
          context.clip();
          paint();
          context.restore();
          if (values.guides) drawGuides(context, shape, width, height);
        },
      }}
      code={(values) => {
        try {
          return [
            { label: 'CSS', text: buildCss(values), filename: 'clip-path.css' },
            { label: s.clipPathValue, text: clipPathValue(values) },
          ];
        } catch {
          // The preview already shows why the points cannot be read.
          return [];
        }
      }}
    />
  );
}
