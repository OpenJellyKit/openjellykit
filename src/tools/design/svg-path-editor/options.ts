import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const PRECISION_LABELS = {
  '0': s.precision0,
  '1': s.precision1,
  '2': s.precision2,
  '3': s.precision3,
  '4': s.precision4,
} as const;

export type PrecisionChoice = keyof typeof PRECISION_LABELS;

export const FILL_MODE_LABELS = {
  tint: s.fillTint,
  solid: s.fillSolid,
  stroke: s.fillStroke,
} as const;

export type FillMode = keyof typeof FILL_MODE_LABELS;

export const fields = {
  precision: field.select(s.precision, PRECISION_LABELS, '2'),
  minify: field.toggle(s.minify, false),
  showGrid: field.toggle(s.showGrid, true),
  showPoints: field.toggle(s.showPoints, true),
  showHandles: field.toggle(s.showHandles, true),
  fillMode: field.select(s.fillMode, FILL_MODE_LABELS, 'tint'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
