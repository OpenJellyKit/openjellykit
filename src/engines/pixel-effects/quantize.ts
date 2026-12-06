export type Rgb = [number, number, number];

function range(colors: readonly Rgb[], channel: 0 | 1 | 2): number {
  let min = Infinity;
  let max = -Infinity;
  for (const color of colors) {
    const v = color[channel];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return colors.length ? max - min : 0;
}

function widest(colors: readonly Rgb[]): { channel: 0 | 1 | 2; spread: number } {
  const spreads = [range(colors, 0), range(colors, 1), range(colors, 2)] as const;
  const channel =
    spreads[0] >= spreads[1] && spreads[0] >= spreads[2] ? 0 : spreads[1] >= spreads[2] ? 1 : 2;
  return { channel, spread: spreads[channel] };
}

function mean(colors: readonly Rgb[]): Rgb {
  let r = 0;
  let g = 0;
  let b = 0;
  for (const [cr, cg, cb] of colors) {
    r += cr;
    g += cg;
    b += cb;
  }
  const n = colors.length || 1;
  return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
}

/**
 * Median cut: repeatedly splits the group of colours with the widest spread in one channel at its
 * median, until there are `count` groups or nothing left to split. Returns each group's mean.
 */
export function medianCut(colors: readonly Rgb[], count: number): Rgb[] {
  if (colors.length === 0) return [];
  const boxes: Rgb[][] = [colors.slice()];
  while (boxes.length < count) {
    let pick = -1;
    let pickSpread = 0;
    let pickChannel: 0 | 1 | 2 = 0;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i] ?? [];
      if (box.length < 2) continue;
      const { channel, spread } = widest(box);
      if (spread > pickSpread) {
        pick = i;
        pickSpread = spread;
        pickChannel = channel;
      }
    }
    if (pick < 0) break;
    const box = (boxes[pick] ?? []).sort((a, b) => a[pickChannel] - b[pickChannel]);
    const half = box.length >> 1;
    boxes.splice(pick, 1, box.slice(0, half), box.slice(half));
  }
  return boxes.map(mean);
}

/** The palette entry closest to a colour (squared RGB distance); the colour itself if no palette. */
export function nearestColor(palette: readonly Rgb[], r: number, g: number, b: number): Rgb {
  let best: Rgb = [r, g, b];
  let bestDistance = Infinity;
  for (const color of palette) {
    const d = (color[0] - r) ** 2 + (color[1] - g) ** 2 + (color[2] - b) ** 2;
    if (d < bestDistance) {
      bestDistance = d;
      best = color;
    }
  }
  return best;
}
