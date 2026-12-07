/*
 * The sample picture: a made-up emblem drawn here from plain shapes, so there is something to
 * trace the moment the page opens. It is built to show what tracing has to get right: flat areas
 * of six colors, curves, sharp corners, a ring with a hole in it, and shapes inside shapes.
 * Nothing in it is anyone's logo.
 */

export const SAMPLE_SIZE = { width: 720, height: 720 } as const;

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const PAPER = '#f3ead7';
const NAVY = '#1d3557';
const SEA = '#2a9d8f';
const SUN = '#f4b740';
const SNOW = '#ffffff';
const EARTH = '#e76f51';

function disc(context: Context, x: number, y: number, radius: number, color: string) {
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fillStyle = color;
  context.fill();
}

function polygon(context: Context, points: readonly (readonly [number, number])[], color: string) {
  context.beginPath();
  points.forEach(([x, y], index) => (index === 0 ? context.moveTo(x, y) : context.lineTo(x, y)));
  context.closePath();
  context.fillStyle = color;
  context.fill();
}

function star(context: Context, cx: number, cy: number, outer: number, color: string) {
  const points: [number, number][] = [];
  for (let index = 0; index < 10; index += 1) {
    const radius = index % 2 === 0 ? outer : outer * 0.42;
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
  }
  polygon(context, points, color);
}

/** Draws the sample onto a canvas of `SAMPLE_SIZE`. Every pixel ends up opaque. */
export function drawSample(context: Context): void {
  const { width, height } = SAMPLE_SIZE;
  const cx = width / 2;
  const cy = height / 2;
  context.fillStyle = PAPER;
  context.fillRect(0, 0, width, height);

  // The sky: a disc of sea green. What is drawn on it is cut to a slightly larger circle, and
  // the navy ring is laid over the lot at the end, so that every edge is one clean edge.
  disc(context, cx, cy, 262, SEA);

  context.save();
  context.beginPath();
  context.arc(cx, cy, 262, 0, Math.PI * 2);
  context.clip();

  // The sun, a ring with the sky showing through its middle.
  context.beginPath();
  context.arc(cx + 112, cy - 112, 62, 0, Math.PI * 2);
  context.arc(cx + 112, cy - 112, 30, 0, Math.PI * 2, true);
  context.fillStyle = SUN;
  context.fill();

  // Two peaks with snow on them.
  polygon(
    context,
    [
      [cx - 250, cy + 150],
      [cx - 92, cy - 132],
      [cx + 38, cy + 150],
    ],
    NAVY,
  );
  polygon(
    context,
    [
      [cx - 40, cy + 150],
      [cx + 74, cy - 34],
      [cx + 214, cy + 150],
    ],
    NAVY,
  );
  polygon(
    context,
    [
      [cx - 92, cy - 132],
      [cx - 134, cy - 57],
      [cx - 106, cy - 40],
      [cx - 84, cy - 66],
      [cx - 62, cy - 42],
      [cx - 46, cy - 62],
    ],
    SNOW,
  );
  polygon(
    context,
    [
      [cx + 74, cy - 34],
      [cx + 42, cy + 18],
      [cx + 64, cy + 30],
      [cx + 80, cy + 12],
      [cx + 98, cy + 30],
      [cx + 110, cy + 13],
    ],
    SNOW,
  );

  // Rolling ground under them.
  context.beginPath();
  context.moveTo(cx - 270, cy + 120);
  context.bezierCurveTo(cx - 150, cy + 60, cx - 60, cy + 190, cx + 60, cy + 128);
  context.bezierCurveTo(cx + 140, cy + 88, cx + 210, cy + 110, cx + 270, cy + 150);
  context.lineTo(cx + 270, cy + 270);
  context.lineTo(cx - 270, cy + 270);
  context.closePath();
  context.fillStyle = EARTH;
  context.fill();

  context.beginPath();
  context.moveTo(cx - 270, cy + 196);
  context.bezierCurveTo(cx - 120, cy + 150, cx + 20, cy + 250, cx + 270, cy + 186);
  context.lineTo(cx + 270, cy + 270);
  context.lineTo(cx - 270, cy + 270);
  context.closePath();
  context.fillStyle = SUN;
  context.fill();
  context.restore();

  // The badge's ring.
  context.beginPath();
  context.arc(cx, cy, 300, 0, Math.PI * 2);
  context.arc(cx, cy, 258, 0, Math.PI * 2, true);
  context.fillStyle = NAVY;
  context.fill();

  // Stars in the sky and on the ring.
  star(context, cx - 150, cy - 150, 22, SNOW);
  star(context, cx - 60, cy - 196, 13, SNOW);
  star(context, cx, cy - 279, 15, SUN);
  star(context, cx, cy + 279, 15, SUN);
  disc(context, cx - 279, cy, 9, SNOW);
  disc(context, cx + 279, cy, 9, SNOW);
}
