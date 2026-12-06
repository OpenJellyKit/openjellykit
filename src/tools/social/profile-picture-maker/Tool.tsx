'use client';

import { decodeBitmap, drawSmooth } from '@/engines/image-canvas';
import { VisualShell } from '@/shells';
import { avatarGeometry, fileName, placePhoto, sideFor, type Box } from './logic';
import { fields } from './options';
import { s } from './strings';

/** Traces a square with rounded corners; arcTo works in every browser, unlike roundRect in older Safari. */
function tracePath(context: CanvasRenderingContext2D, box: Box) {
  const { x, y, side } = box;
  const radius = Math.min(box.radius, side / 2);
  context.beginPath();
  if (radius <= 0) {
    context.rect(x, y, side, side);
    return;
  }
  context.moveTo(x + radius, y);
  context.arcTo(x + side, y, x + side, y + side, radius);
  context.arcTo(x + side, y + side, x, y + side, radius);
  context.arcTo(x, y + side, x, y, radius);
  context.arcTo(x, y, x + side, y, radius);
  context.closePath();
}

const SHAPE_NAME = { circle: s.shapeCircle, rounded: s.shapeRounded, square: s.shapeSquare };

export default function ProfilePictureMaker() {
  return (
    <VisualShell
      fields={fields}
      source={{ decode: decodeBitmap, title: s.chooseAPhoto, hint: s.photoHint }}
      canvas={{
        size: (values) => {
          const side = sideFor(values.size);
          return { width: side, height: side };
        },
        filename: (values) => fileName(values.shape, sideFor(values.size)),
        formats: ['png'],
        alt: (values) => s.alt(SHAPE_NAME[values.shape], sideFor(values.size)),
        draw: (context, values, { width, source }) => {
          const { outer, inner, ring } = avatarGeometry(width, values.ringWidth, values.shape);
          if (values.shape === 'square' || !values.transparentCorners) {
            context.fillStyle = values.background;
            context.fillRect(0, 0, width, width);
          }
          if (ring > 0) {
            tracePath(context, outer);
            context.fillStyle = values.ringColor;
            context.fill();
          }
          context.save();
          tracePath(context, inner);
          context.clip();
          context.fillStyle = values.background;
          context.fillRect(inner.x, inner.y, inner.side, inner.side);
          if (source) {
            const rect = placePhoto(source, inner, values);
            // Halves a large photo first, so it is not aliased in Firefox.
            drawSmooth(context, source, rect.x, rect.y, rect.width, rect.height);
          }
          context.restore();
        },
      }}
    />
  );
}
