import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const SHAPES_2D = [
  'square',
  'rectangle',
  'triangle',
  'circle',
  'ellipse',
  'trapezoid',
  'parallelogram',
  'polygon',
  'sector',
  'annulus',
] as const;

export const SHAPES_3D = [
  'cube',
  'cuboid',
  'sphere',
  'hemisphere',
  'cylinder',
  'cone',
  'frustum',
  'pyramid',
  'torus',
] as const;

export type Shape = (typeof SHAPES_2D)[number] | (typeof SHAPES_3D)[number];

/** The one measure a circle is worked out from. */
export const CIRCLE_FROM = ['radius', 'diameter', 'circumference', 'area'] as const;
export type CircleFrom = (typeof CIRCLE_FROM)[number];

const on = (...shapes: Shape[]) => ({
  when: (values: Record<string, FieldValue>) => shapes.includes(values.shape as Shape),
});

const size = (label: string, initial: number, ...shapes: Shape[]) =>
  field.number(label, initial, { min: 0, ...on(...shapes) });

const RADIUS_SHAPES: Shape[] = [
  'circle',
  'sector',
  'annulus',
  'sphere',
  'hemisphere',
  'cylinder',
  'cone',
];

/** A circle shows the field of its known measure only; a circle from a radius is the default. */
const knownCircle = (values: Record<string, FieldValue>): CircleFrom => {
  const known = CIRCLE_FROM.find((measure) => measure === values.circleFrom);
  return known ?? 'radius';
};

const circleFrom = (known: CircleFrom, label: string, initial: number) =>
  field.number(label, initial, {
    min: 0,
    when: (values) => values.shape === 'circle' && knownCircle(values) === known,
  });

export const fields = {
  shape: field.select(
    s.shape,
    {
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
    },
    'cylinder',
  ),
  circleFrom: field.select(
    s.circleFrom,
    {
      radius: s.radius,
      diameter: s.diameter,
      circumference: s.circumference,
      area: s.area,
    },
    'radius',
    on('circle'),
  ),
  side: size(s.side, 4, 'square', 'cube', 'polygon'),
  sides: field.number(s.sides, 6, { min: 3, max: 1000, step: 1, ...on('polygon') }),
  length: size(s.length, 6, 'rectangle', 'cuboid'),
  width: size(s.width, 4, 'rectangle', 'cuboid'),
  sideA: size(s.sideA, 5, 'triangle'),
  sideB: size(s.sideB, 6, 'triangle'),
  sideC: size(s.sideC, 7, 'triangle'),
  semiMajor: size(s.semiMajor, 5, 'ellipse'),
  semiMinor: size(s.semiMinor, 3, 'ellipse'),
  longBase: size(s.longBase, 10, 'trapezoid'),
  shortBase: size(s.shortBase, 6, 'trapezoid'),
  base: size(s.base, 8, 'parallelogram'),
  slantSide: size(s.slantSide, 12, 'parallelogram'),
  baseSide: size(s.baseSide, 6, 'pyramid'),
  radius: field.number(s.radius, 3, {
    min: 0,
    when: (values) =>
      RADIUS_SHAPES.includes(values.shape as Shape) &&
      (values.shape !== 'circle' || knownCircle(values) === 'radius'),
  }),
  diameter: circleFrom('diameter', s.diameter, 6),
  circumference: circleFrom('circumference', s.circumference, 20),
  area: circleFrom('area', s.area, 50),
  innerRadius: size(s.innerRadius, 2, 'annulus'),
  bottomRadius: size(s.bottomRadius, 4, 'frustum'),
  topRadius: size(s.topRadius, 2, 'frustum'),
  ringRadius: size(s.ringRadius, 5, 'torus'),
  tubeRadius: size(s.tubeRadius, 1.5, 'torus'),
  height: size(
    s.height,
    10,
    'trapezoid',
    'parallelogram',
    'cuboid',
    'cylinder',
    'cone',
    'frustum',
    'pyramid',
  ),
  angle: field.number(s.angle, 60, { min: 0, max: 360, unit: s.degreesUnit, ...on('sector') }),
  unit: field.select(
    s.unit,
    {
      none: s.noUnit,
      mm: s.unit_mm,
      cm: s.unit_cm,
      m: s.unit_m,
      km: s.unit_km,
      in: s.unit_in,
      ft: s.unit_ft,
      yd: s.unit_yd,
      mi: s.unit_mi,
    },
    'cm',
  ),
  decimals: field.number(s.decimals, 3, { min: 0, max: 10, step: 1 }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type Unit = Options['unit'];
