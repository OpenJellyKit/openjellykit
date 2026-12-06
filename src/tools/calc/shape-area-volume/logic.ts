import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow } from '@/lib/readout';
import { SHAPES_3D, type CircleFrom, type Options, type Shape, type Unit } from './options';
import { s } from './strings';

/** A figure and its dimension: 0 for an angle or a count, 1 length, 2 area, 3 volume. */
export type Measure = { key: MeasureKey; value: number; power: 0 | 1 | 2 | 3 };

export type MeasureKey =
  | 'area'
  | 'perimeter'
  | 'circumference'
  | 'surfaceArea'
  | 'lateralArea'
  | 'volume'
  | 'diagonal'
  | 'spaceDiagonal'
  | 'diameter'
  | 'radius'
  | 'arcLength'
  | 'apothem'
  | 'circumradius'
  | 'interiorAngle'
  | 'slantHeight'
  | 'legLength'
  | 'heightTo';

const MAX = 1e9;
const { PI, sqrt, tan, sin } = Math;

/** Metres per unit, exact by definition. */
export const METRES: Record<Exclude<Unit, 'none'>, number> = {
  mm: 0.001,
  cm: 0.01,
  m: 1,
  km: 1000,
  in: 0.0254,
  ft: 0.3048,
  yd: 0.9144,
  mi: 1609.344,
};
export const LITRES_PER_US_GALLON = 3.785411784;

export function is3d(shape: Shape): boolean {
  return (SHAPES_3D as readonly string[]).includes(shape);
}

function positive(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0) throw new ToolError(s.positive(label));
  if (value > MAX) throw new ToolError(s.tooLarge);
  return value;
}

const m = (key: MeasureKey, value: number, power: Measure['power']): Measure => ({
  key,
  value,
  power,
});

export type Circle = { radius: number; diameter: number; circumference: number; area: number };

function knownCircle(o: Options): CircleFrom {
  return o.circleFrom ?? 'radius';
}

/** The measure the circle is worked out from, checked like every other size. */
function circleGiven(o: Options, known: CircleFrom): number {
  switch (known) {
    case 'radius':
      return positive(o.radius, s.radius);
    case 'diameter':
      return positive(o.diameter, s.diameter);
    case 'circumference':
      return positive(o.circumference, s.circumference);
    case 'area':
      return positive(o.area, s.area);
  }
}

/**
 * A whole circle from any one of its measures. Each figure comes straight from
 * the given value, and the given value is returned untouched, so no rounding
 * creeps in through the radius.
 */
export function solveCircle(known: CircleFrom, value: number): Circle {
  switch (known) {
    case 'radius':
      return {
        radius: value,
        diameter: 2 * value,
        circumference: 2 * PI * value,
        area: PI * value * value,
      };
    case 'diameter':
      return {
        radius: value / 2,
        diameter: value,
        circumference: PI * value,
        area: (PI * value * value) / 4,
      };
    case 'circumference':
      return {
        radius: value / (2 * PI),
        diameter: value / PI,
        circumference: value,
        area: (value * value) / (4 * PI),
      };
    case 'area':
      return {
        radius: sqrt(value / PI),
        diameter: 2 * sqrt(value / PI),
        circumference: 2 * sqrt(PI * value),
        area: value,
      };
  }
}

/** Each formula used for a circle, with the given value and the result put in. */
export function circleFormulas(options: Options, decimals: number): ReadoutRow[] {
  const known = knownCircle(options);
  const given = circleGiven(options, known);
  const c = solveCircle(known, given);
  // The given value is shown as typed, not cut to the chosen decimals: fifteen
  // significant digits is every digit a typed decimal keeps, however small it is.
  const v = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 15 }).format(given);
  const len = (value: number) => formatMeasure(value, 1, options.unit, decimals);
  const sq = (value: number) => formatMeasure(value, 2, options.unit, decimals);
  const row = (label: string, value: string): ReadoutRow => ({ label, value, mono: true });
  switch (known) {
    case 'radius':
      return [
        row(s.diameter, s.diameterFromRadius(v, len(c.diameter))),
        row(s.circumference, s.circumferenceFromRadius(v, len(c.circumference))),
        row(s.area, s.areaFromRadius(v, sq(c.area))),
      ];
    case 'diameter':
      return [
        row(s.radius, s.radiusFromDiameter(v, len(c.radius))),
        row(s.circumference, s.circumferenceFromDiameter(v, len(c.circumference))),
        row(s.area, s.areaFromDiameter(v, sq(c.area))),
      ];
    case 'circumference':
      return [
        row(s.radius, s.radiusFromCircumference(v, len(c.radius))),
        row(s.diameter, s.diameterFromCircumference(v, len(c.diameter))),
        row(s.area, s.areaFromCircumference(v, sq(c.area))),
      ];
    case 'area':
      return [
        row(s.radius, s.radiusFromArea(v, len(c.radius))),
        row(s.diameter, s.diameterFromArea(v, len(c.diameter))),
        row(s.circumference, s.circumferenceFromArea(v, len(c.circumference))),
      ];
  }
}

/** Every figure for the shape, in the person's unit. Throws ToolError for impossible sizes. */
export function measure(o: Options): Measure[] {
  switch (o.shape) {
    case 'square': {
      const a = positive(o.side, s.side);
      return [m('area', a * a, 2), m('perimeter', 4 * a, 1), m('diagonal', a * sqrt(2), 1)];
    }
    case 'rectangle': {
      const l = positive(o.length, s.length);
      const w = positive(o.width, s.width);
      return [
        m('area', l * w, 2),
        m('perimeter', 2 * (l + w), 1),
        m('diagonal', Math.hypot(l, w), 1),
      ];
    }
    case 'triangle': {
      const a = positive(o.sideA, s.sideA);
      const b = positive(o.sideB, s.sideB);
      const c = positive(o.sideC, s.sideC);
      const longest = Math.max(a, b, c);
      if (longest >= (a + b + c - longest) * (1 - 1e-12)) throw new ToolError(s.triangleInequality);
      // Heron's formula in the form that stays accurate for needle-thin triangles.
      const [x, y, z] = [a, b, c].sort((p, q) => q - p) as [number, number, number];
      const area = 0.25 * sqrt((x + (y + z)) * (z - (x - y)) * (z + (x - y)) * (x + (y - z)));
      return [m('area', area, 2), m('perimeter', a + b + c, 1), m('heightTo', (2 * area) / a, 1)];
    }
    case 'circle': {
      const known = knownCircle(o);
      const c = solveCircle(known, circleGiven(o, known));
      const figures = [
        m('area', c.area, 2),
        m('circumference', c.circumference, 1),
        m('diameter', c.diameter, 1),
      ];
      // The radius is listed when it was worked out rather than typed.
      return known === 'radius' ? figures : [...figures, m('radius', c.radius, 1)];
    }
    case 'ellipse': {
      const a = positive(o.semiMajor, s.semiMajor);
      const b = positive(o.semiMinor, s.semiMinor);
      const h = ((a - b) / (a + b)) ** 2;
      const perimeter = PI * (a + b) * (1 + (3 * h) / (10 + sqrt(4 - 3 * h)));
      return [m('area', PI * a * b, 2), m('perimeter', perimeter, 1)];
    }
    case 'trapezoid': {
      const long = positive(o.longBase, s.longBase);
      const short = positive(o.shortBase, s.shortBase);
      const h = positive(o.height, s.height);
      if (short >= long) throw new ToolError(s.shortBaseTooBig);
      const leg = Math.hypot((long - short) / 2, h);
      return [
        m('area', ((long + short) / 2) * h, 2),
        m('perimeter', long + short + 2 * leg, 1),
        m('legLength', leg, 1),
      ];
    }
    case 'parallelogram': {
      const b = positive(o.base, s.base);
      const side = positive(o.slantSide, s.slantSide);
      const h = positive(o.height, s.height);
      if (h > side) throw new ToolError(s.heightTooBig);
      return [m('area', b * h, 2), m('perimeter', 2 * (b + side), 1)];
    }
    case 'polygon': {
      const n = o.sides;
      if (!Number.isInteger(n) || n < 3 || n > 1000) throw new ToolError(s.wholeSides);
      const a = positive(o.side, s.side);
      const apothem = a / (2 * tan(PI / n));
      return [
        m('area', (n * a * apothem) / 2, 2),
        m('perimeter', n * a, 1),
        m('apothem', apothem, 1),
        m('circumradius', a / (2 * sin(PI / n)), 1),
        m('interiorAngle', ((n - 2) * 180) / n, 0),
      ];
    }
    case 'sector': {
      const r = positive(o.radius, s.radius);
      const angle = o.angle;
      if (!Number.isFinite(angle) || angle <= 0 || angle > 360) throw new ToolError(s.sectorAngle);
      const arc = (angle / 360) * 2 * PI * r;
      return [
        m('area', (angle / 360) * PI * r * r, 2),
        m('perimeter', angle === 360 ? arc : arc + 2 * r, 1),
        m('arcLength', arc, 1),
      ];
    }
    case 'annulus': {
      const outer = positive(o.radius, s.radius);
      const inner = positive(o.innerRadius, s.innerRadius);
      if (inner >= outer) throw new ToolError(s.innerTooBig);
      return [
        m('area', PI * (outer * outer - inner * inner), 2),
        m('perimeter', 2 * PI * (outer + inner), 1),
      ];
    }
    case 'cube': {
      const a = positive(o.side, s.side);
      return [
        m('volume', a ** 3, 3),
        m('surfaceArea', 6 * a * a, 2),
        m('spaceDiagonal', a * sqrt(3), 1),
      ];
    }
    case 'cuboid': {
      const l = positive(o.length, s.length);
      const w = positive(o.width, s.width);
      const h = positive(o.height, s.height);
      return [
        m('volume', l * w * h, 3),
        m('surfaceArea', 2 * (l * w + l * h + w * h), 2),
        m('spaceDiagonal', sqrt(l * l + w * w + h * h), 1),
      ];
    }
    case 'sphere': {
      const r = positive(o.radius, s.radius);
      return [
        m('volume', (4 / 3) * PI * r ** 3, 3),
        m('surfaceArea', 4 * PI * r * r, 2),
        m('circumference', 2 * PI * r, 1),
      ];
    }
    case 'hemisphere': {
      const r = positive(o.radius, s.radius);
      return [
        m('volume', (2 / 3) * PI * r ** 3, 3),
        m('surfaceArea', 3 * PI * r * r, 2),
        m('lateralArea', 2 * PI * r * r, 2),
      ];
    }
    case 'cylinder': {
      const r = positive(o.radius, s.radius);
      const h = positive(o.height, s.height);
      return [
        m('volume', PI * r * r * h, 3),
        m('surfaceArea', 2 * PI * r * (r + h), 2),
        m('lateralArea', 2 * PI * r * h, 2),
      ];
    }
    case 'cone': {
      const r = positive(o.radius, s.radius);
      const h = positive(o.height, s.height);
      const slant = Math.hypot(r, h);
      return [
        m('volume', (PI * r * r * h) / 3, 3),
        m('surfaceArea', PI * r * (r + slant), 2),
        m('lateralArea', PI * r * slant, 2),
        m('slantHeight', slant, 1),
      ];
    }
    case 'frustum': {
      const R = positive(o.bottomRadius, s.bottomRadius);
      const r = positive(o.topRadius, s.topRadius);
      const h = positive(o.height, s.height);
      const slant = Math.hypot(R - r, h);
      return [
        m('volume', (PI * h * (R * R + R * r + r * r)) / 3, 3),
        m('surfaceArea', PI * (R * R + r * r + (R + r) * slant), 2),
        m('lateralArea', PI * (R + r) * slant, 2),
        m('slantHeight', slant, 1),
      ];
    }
    case 'pyramid': {
      const a = positive(o.baseSide, s.baseSide);
      const h = positive(o.height, s.height);
      const slant = Math.hypot(a / 2, h);
      return [
        m('volume', (a * a * h) / 3, 3),
        m('surfaceArea', a * a + 2 * a * slant, 2),
        m('lateralArea', 2 * a * slant, 2),
        m('slantHeight', slant, 1),
      ];
    }
    case 'torus': {
      const R = positive(o.ringRadius, s.ringRadius);
      const r = positive(o.tubeRadius, s.tubeRadius);
      if (r >= R) throw new ToolError(s.torusRadii);
      return [m('volume', 2 * PI * PI * R * r * r, 3), m('surfaceArea', 4 * PI * PI * R * r, 2)];
    }
  }
}

const SHAPE_LABEL: Record<Shape, string> = {
  square: s.square,
  rectangle: s.rectangle,
  triangle: s.triangle,
  circle: s.circle,
  ellipse: s.ellipse,
  trapezoid: s.trapezoid,
  parallelogram: s.parallelogram,
  polygon: s.polygon,
  sector: s.sector,
  annulus: s.annulus,
  cube: s.cube,
  cuboid: s.cuboid,
  sphere: s.sphere,
  hemisphere: s.hemisphere,
  cylinder: s.cylinder,
  cone: s.cone,
  frustum: s.frustum,
  pyramid: s.pyramid,
  torus: s.torus,
};

function decimalsOf(options: Options): number {
  const d = Number.isFinite(options.decimals) ? Math.round(options.decimals) : 3;
  return Math.min(10, Math.max(0, d));
}

/** A figure with its unit: "12.566 cm²". Without a unit, the bare number. */
export function formatMeasure(
  value: number,
  power: Measure['power'],
  unit: Unit,
  decimals: number,
): string {
  const text = formatNumber(value, decimals);
  if (power === 0) return s.degrees(text);
  if (unit === 'none') return text;
  const name = s[`unit_${unit}`];
  const symbol = power === 1 ? name : power === 2 ? s.squared(name) : s.cubed(name);
  return s.withUnit(text, symbol);
}

export function shapeReadout(options: Options): Readout {
  const figures = measure(options);
  const decimals = decimalsOf(options);
  const show = (figure: Measure) =>
    formatMeasure(figure.value, figure.power, options.unit, decimals);
  const [headline, second, ...rest] = figures;
  const three = is3d(options.shape);
  const rows: ReadoutRow[] = rest.map((figure) => ({ label: s[figure.key], value: show(figure) }));

  const volume = figures.find((figure) => figure.key === 'volume');
  if (volume && options.unit !== 'none') {
    const litres = volume.value * METRES[options.unit] ** 3 * 1000;
    rows.push(
      { label: s.litres, value: formatNumber(litres, decimals) },
      { label: s.usGallons, value: formatNumber(litres / LITRES_PER_US_GALLON, decimals) },
    );
  }

  const label = SHAPE_LABEL[options.shape];
  const headlineText = headline ? show(headline) : '';
  return {
    summary: {
      tone: 'ok',
      text: three ? s.summary3d(label, headlineText) : s.summary2d(label, headlineText),
    },
    sections: [
      {
        kind: 'stats',
        stats: [headline, second].flatMap((figure) =>
          figure ? [{ label: s[figure.key], value: show(figure) }] : [],
        ),
      },
      ...(rows.length > 0 ? [{ kind: 'rows' as const, rows }] : []),
      ...(options.shape === 'circle'
        ? [
            {
              kind: 'rows' as const,
              title: s.formulasTitle,
              rows: circleFormulas(options, decimals),
            },
          ]
        : []),
      ...(options.shape === 'ellipse'
        ? [{ kind: 'note' as const, tone: 'info' as const, text: s.ellipseNote }]
        : []),
    ],
  };
}
