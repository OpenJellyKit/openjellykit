/**
 * Shape outlines as paths in the shape's own box: the common preset shapes,
 * connectors, and custom (freeform) geometry with numeric coordinates.
 * Anything else is reported as a shape this model cannot draw.
 */
import type { PathCommand, ShapePath } from './model';
import { attr, child, children, intAttr, type El } from './xml';

/** Bezier handle length for a quarter ellipse. */
const KAPPA = 0.5522847498;

type Adjust = (name: string, fallback: number) => number;

function polygon(points: readonly (readonly [number, number])[], fill = true): ShapePath {
  const commands: PathCommand[] = points.map(([x, y], index) => ({
    op: index === 0 ? 'M' : 'L',
    x,
    y,
  }));
  commands.push({ op: 'Z' });
  return { commands, fill, stroke: true };
}

function open(points: readonly (readonly [number, number])[]): ShapePath {
  return {
    commands: points.map(([x, y], index) => ({ op: index === 0 ? 'M' : 'L', x, y })),
    fill: false,
    stroke: true,
  };
}

export function ellipsePath(w: number, h: number): ShapePath {
  const rx = w / 2;
  const ry = h / 2;
  const kx = rx * KAPPA;
  const ky = ry * KAPPA;
  return {
    commands: [
      { op: 'M', x: w, y: ry },
      { op: 'C', x1: w, y1: ry + ky, x2: rx + kx, y2: h, x: rx, y: h },
      { op: 'C', x1: rx - kx, y1: h, x2: 0, y2: ry + ky, x: 0, y: ry },
      { op: 'C', x1: 0, y1: ry - ky, x2: rx - kx, y2: 0, x: rx, y: 0 },
      { op: 'C', x1: rx + kx, y1: 0, x2: w, y2: ry - ky, x: w, y: ry },
      { op: 'Z' },
    ],
    fill: true,
    stroke: true,
  };
}

export function roundRectPath(w: number, h: number, radius: number): ShapePath {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  if (r === 0) return rectPath(w, h);
  const k = r * (1 - KAPPA);
  return {
    commands: [
      { op: 'M', x: r, y: 0 },
      { op: 'L', x: w - r, y: 0 },
      { op: 'C', x1: w - k, y1: 0, x2: w, y2: k, x: w, y: r },
      { op: 'L', x: w, y: h - r },
      { op: 'C', x1: w, y1: h - k, x2: w - k, y2: h, x: w - r, y: h },
      { op: 'L', x: r, y: h },
      { op: 'C', x1: k, y1: h, x2: 0, y2: h - k, x: 0, y: h - r },
      { op: 'L', x: 0, y: r },
      { op: 'C', x1: 0, y1: k, x2: k, y2: 0, x: r, y: 0 },
      { op: 'Z' },
    ],
    fill: true,
    stroke: true,
  };
}

export function rectPath(w: number, h: number): ShapePath {
  return polygon([
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ]);
}

/** Paths for a preset shape, or null for one this model does not draw. */
export function presetPaths(
  preset: string,
  w: number,
  h: number,
  adjust: Adjust,
): ShapePath[] | null {
  const ss = Math.min(w, h);
  switch (preset) {
    case 'rect':
    case 'flowChartProcess':
      return [rectPath(w, h)];
    case 'roundRect':
      return [roundRectPath(w, h, ss * adjust('adj', 16667))];
    case 'flowChartAlternateProcess':
      return [roundRectPath(w, h, ss * 0.16667)];
    case 'flowChartTerminator':
      return [roundRectPath(w, h, ss / 2)];
    case 'ellipse':
    case 'flowChartConnector':
      return [ellipsePath(w, h)];
    case 'line':
    case 'straightConnector1':
      return [
        open([
          [0, 0],
          [w, h],
        ]),
      ];
    case 'bentConnector2':
      return [
        open([
          [0, 0],
          [w, 0],
          [w, h],
        ]),
      ];
    case 'bentConnector3': {
      const x = w * adjust('adj1', 50000);
      return [
        open([
          [0, 0],
          [x, 0],
          [x, h],
          [w, h],
        ]),
      ];
    }
    case 'curvedConnector3': {
      const x = w * adjust('adj1', 50000);
      return [
        {
          commands: [
            { op: 'M', x: 0, y: 0 },
            { op: 'C', x1: x, y1: 0, x2: x, y2: h, x: w, y: h },
          ],
          fill: false,
          stroke: true,
        },
      ];
    }
    case 'triangle': {
      const x = w * adjust('adj', 50000);
      return [
        polygon([
          [x, 0],
          [w, h],
          [0, h],
        ]),
      ];
    }
    case 'rtTriangle':
      return [
        polygon([
          [0, 0],
          [w, h],
          [0, h],
        ]),
      ];
    case 'diamond':
    case 'flowChartDecision':
      return [
        polygon([
          [w / 2, 0],
          [w, h / 2],
          [w / 2, h],
          [0, h / 2],
        ]),
      ];
    case 'parallelogram':
    case 'flowChartInputOutput': {
      const x = Math.min(w, ss * adjust('adj', 25000));
      return [
        polygon([
          [x, 0],
          [w, 0],
          [w - x, h],
          [0, h],
        ]),
      ];
    }
    case 'trapezoid': {
      const x = Math.min(w / 2, ss * adjust('adj', 25000));
      return [
        polygon([
          [0, h],
          [x, 0],
          [w - x, 0],
          [w, h],
        ]),
      ];
    }
    case 'pentagon':
      return [
        polygon([
          [w / 2, 0],
          [w, h * 0.382],
          [w * 0.809, h],
          [w * 0.191, h],
          [0, h * 0.382],
        ]),
      ];
    case 'hexagon': {
      const x = Math.min(w / 2, ss * adjust('adj', 25000));
      return [
        polygon([
          [x, 0],
          [w - x, 0],
          [w, h / 2],
          [w - x, h],
          [x, h],
          [0, h / 2],
        ]),
      ];
    }
    case 'octagon': {
      const x = Math.min(w / 2, h / 2, ss * adjust('adj', 29289));
      return [
        polygon([
          [x, 0],
          [w - x, 0],
          [w, x],
          [w, h - x],
          [w - x, h],
          [x, h],
          [0, h - x],
          [0, x],
        ]),
      ];
    }
    case 'homePlate': {
      const x = w - Math.min(w, ss * adjust('adj', 50000));
      return [
        polygon([
          [0, 0],
          [x, 0],
          [w, h / 2],
          [x, h],
          [0, h],
        ]),
      ];
    }
    case 'chevron': {
      const x = Math.min(w / 2, ss * adjust('adj', 50000));
      return [
        polygon([
          [0, 0],
          [w - x, 0],
          [w, h / 2],
          [w - x, h],
          [0, h],
          [x, h / 2],
        ]),
      ];
    }
    case 'rightArrow':
    case 'leftArrow': {
      const shaft = (h * adjust('adj1', 50000)) / 2;
      const head = Math.min(w, ss * adjust('adj2', 50000));
      const x = w - head;
      const points: [number, number][] = [
        [0, h / 2 - shaft],
        [x, h / 2 - shaft],
        [x, 0],
        [w, h / 2],
        [x, h],
        [x, h / 2 + shaft],
        [0, h / 2 + shaft],
      ];
      return [polygon(preset === 'leftArrow' ? points.map(([px, py]) => [w - px, py]) : points)];
    }
    case 'downArrow':
    case 'upArrow': {
      const shaft = (w * adjust('adj1', 50000)) / 2;
      const head = Math.min(h, ss * adjust('adj2', 50000));
      const y = h - head;
      const points: [number, number][] = [
        [w / 2 - shaft, 0],
        [w / 2 - shaft, y],
        [0, y],
        [w / 2, h],
        [w, y],
        [w / 2 + shaft, y],
        [w / 2 + shaft, 0],
      ];
      return [polygon(preset === 'upArrow' ? points.map(([px, py]) => [px, h - py]) : points)];
    }
    case 'plus': {
      const x = Math.min(w / 2, h / 2, ss * adjust('adj', 25000));
      return [
        polygon([
          [x, 0],
          [w - x, 0],
          [w - x, x],
          [w, x],
          [w, h - x],
          [w - x, h - x],
          [w - x, h],
          [x, h],
          [x, h - x],
          [0, h - x],
          [0, x],
          [x, x],
        ]),
      ];
    }
    default:
      return null;
  }
}

/** The `adj` values of a preset's `a:avLst`, as fractions (100000 = 1). */
export function adjustments(avLst: El | undefined): Adjust {
  const values = new Map<string, number>();
  for (const guide of children(avLst, 'a:gd')) {
    const match = /^val\s+(-?\d+)$/.exec((attr(guide, 'fmla') ?? '').trim());
    const name = attr(guide, 'name');
    if (match && name) values.set(name, Number(match[1]));
  }
  return (name, fallback) => (values.get(name) ?? fallback) / 100_000;
}

function number(value: string | undefined): number | null {
  if (value === undefined || !/^-?\d+(?:\.\d+)?$/.test(value.trim())) return null;
  return Number(value);
}

/**
 * Appends an elliptical arc as cubic curves. DrawingML gives the start and
 * sweep as visual angles (60000ths of a degree) on an ellipse with radii
 * wR and hR, starting from the current point.
 */
function arcTo(
  commands: PathCommand[],
  from: { x: number; y: number },
  rx: number,
  ry: number,
  startDegrees: number,
  sweepDegrees: number,
): { x: number; y: number } {
  if (rx <= 0 || ry <= 0 || sweepDegrees === 0) return from;
  const parametric = (degrees: number) => {
    const radians = (degrees * Math.PI) / 180;
    return Math.atan2(rx * Math.sin(radians), ry * Math.cos(radians));
  };
  const start = parametric(startDegrees);
  let end = parametric(startDegrees + sweepDegrees);
  // Keep the direction and the number of turns of the sweep.
  const turns = Math.trunc(sweepDegrees / 360);
  if (sweepDegrees > 0) {
    while (end <= start) end += 2 * Math.PI;
    end += turns * 2 * Math.PI;
  } else {
    while (end >= start) end -= 2 * Math.PI;
    end += turns * 2 * Math.PI;
  }
  const cx = from.x - rx * Math.cos(start);
  const cy = from.y - ry * Math.sin(start);
  const segments = Math.max(1, Math.ceil(Math.abs(end - start) / (Math.PI / 2)));
  const step = (end - start) / segments;
  const k = (4 / 3) * Math.tan(step / 4);
  let angle = start;
  let point = from;
  for (let index = 0; index < segments; index += 1) {
    const next = angle + step;
    const x = cx + rx * Math.cos(next);
    const y = cy + ry * Math.sin(next);
    commands.push({
      op: 'C',
      x1: point.x - k * rx * Math.sin(angle),
      y1: point.y + k * ry * Math.cos(angle),
      x2: x + k * rx * Math.sin(next),
      y2: y - k * ry * Math.cos(next),
      x,
      y,
    });
    point = { x, y };
    angle = next;
  }
  return point;
}

/**
 * Custom geometry (`a:custGeom`) scaled to a w × h box. Null when a
 * coordinate is a formula rather than a number: guides are not evaluated.
 */
export function customPaths(geometry: El, w: number, h: number): ShapePath[] | null {
  const result: ShapePath[] = [];
  for (const pathElement of children(child(geometry, 'a:pathLst'), 'a:path')) {
    const pathW = intAttr(pathElement, 'w') ?? 0;
    const pathH = intAttr(pathElement, 'h') ?? 0;
    const sx = pathW > 0 ? w / pathW : 1 / 12700;
    const sy = pathH > 0 ? h / pathH : 1 / 12700;
    const commands: PathCommand[] = [];
    let current = { x: 0, y: 0 };
    let start = { x: 0, y: 0 };
    const point = (pt: El | undefined): { x: number; y: number } | null => {
      const x = number(attr(pt, 'x'));
      const y = number(attr(pt, 'y'));
      return x === null || y === null ? null : { x: x * sx, y: y * sy };
    };
    for (const command of pathElement.children) {
      const pts = children(command, 'a:pt').map(point);
      if (pts.some((pt) => pt === null)) return null;
      const p = pts as { x: number; y: number }[];
      switch (command.name) {
        case 'a:moveTo':
          if (!p[0]) return null;
          commands.push({ op: 'M', ...p[0] });
          current = p[0];
          start = p[0];
          break;
        case 'a:lnTo':
          if (!p[0]) return null;
          commands.push({ op: 'L', ...p[0] });
          current = p[0];
          break;
        case 'a:cubicBezTo': {
          const [a, b, c] = p;
          if (!a || !b || !c) return null;
          commands.push({ op: 'C', x1: a.x, y1: a.y, x2: b.x, y2: b.y, x: c.x, y: c.y });
          current = c;
          break;
        }
        case 'a:quadBezTo': {
          const [control, end] = p;
          if (!control || !end) return null;
          commands.push({
            op: 'C',
            x1: current.x + (2 / 3) * (control.x - current.x),
            y1: current.y + (2 / 3) * (control.y - current.y),
            x2: end.x + (2 / 3) * (control.x - end.x),
            y2: end.y + (2 / 3) * (control.y - end.y),
            x: end.x,
            y: end.y,
          });
          current = end;
          break;
        }
        case 'a:arcTo': {
          const wR = number(attr(command, 'wR'));
          const hR = number(attr(command, 'hR'));
          const stAng = number(attr(command, 'stAng'));
          const swAng = number(attr(command, 'swAng'));
          if (wR === null || hR === null || stAng === null || swAng === null) return null;
          current = arcTo(commands, current, wR * sx, hR * sy, stAng / 60_000, swAng / 60_000);
          break;
        }
        case 'a:close':
          commands.push({ op: 'Z' });
          current = start;
          break;
        default:
          break;
      }
    }
    if (commands.length === 0) continue;
    result.push({
      commands,
      fill: attr(pathElement, 'fill') !== 'none',
      stroke: attr(pathElement, 'stroke') !== '0' && attr(pathElement, 'stroke') !== 'false',
    });
  }
  return result.length > 0 ? result : null;
}
