/*
 * The sample picture: a small landscape drawn here, so that anyone can try the tool without a
 * file of their own. Loaded only when the sample is asked for.
 */

export const SAMPLE_SIZE = { width: 1200, height: 800 } as const;

type Hill = { base: number; rise: number; waves: number; shift: number; color: string };

const HILLS: readonly Hill[] = [
  { base: 0.6, rise: 0.09, waves: 1.3, shift: 0.4, color: '#7fb0a8' },
  { base: 0.7, rise: 0.07, waves: 2.1, shift: 1.9, color: '#3f8f88' },
  { base: 0.82, rise: 0.05, waves: 3.2, shift: 0.7, color: '#1f5f5b' },
];

/** Draws the sample onto a canvas of `SAMPLE_SIZE`. Every pixel ends up opaque. */
export function drawSample(context: CanvasRenderingContext2D): void {
  const { width, height } = SAMPLE_SIZE;

  const sky = context.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#f3c98b');
  sky.addColorStop(0.55, '#f7e3c4');
  sky.addColorStop(1, '#f4ecdd');
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);

  // Off centre on purpose: a subject to place on a line of thirds.
  const sun = { x: width * 0.72, y: height * 0.34, r: height * 0.11 };
  const glow = context.createRadialGradient(sun.x, sun.y, sun.r * 0.6, sun.x, sun.y, sun.r * 3);
  glow.addColorStop(0, 'rgba(255, 244, 214, 0.9)');
  glow.addColorStop(1, 'rgba(255, 244, 214, 0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#fff6df';
  context.beginPath();
  context.arc(sun.x, sun.y, sun.r, 0, Math.PI * 2);
  context.fill();

  for (const hill of HILLS) {
    context.fillStyle = hill.color;
    context.beginPath();
    context.moveTo(0, height);
    for (let x = 0; x <= width; x += 8) {
      const t = (x / width) * Math.PI * 2;
      const y =
        height *
        (hill.base -
          hill.rise * Math.sin(t * hill.waves + hill.shift) -
          hill.rise * 0.4 * Math.sin(t * hill.waves * 2.3 + hill.shift * 2));
      context.lineTo(x, y);
    }
    context.lineTo(width, height);
    context.closePath();
    context.fill();
  }

  // A lone tree, left of centre, to give a crop something to frame.
  const tree = { x: width * 0.27, y: height * 0.73 };
  context.fillStyle = '#17403d';
  context.fillRect(tree.x - 5, tree.y - 70, 10, 78);
  context.beginPath();
  context.arc(tree.x, tree.y - 96, 46, 0, Math.PI * 2);
  context.arc(tree.x - 30, tree.y - 70, 32, 0, Math.PI * 2);
  context.arc(tree.x + 32, tree.y - 72, 34, 0, Math.PI * 2);
  context.fill();
}
