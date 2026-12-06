import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

/*
 * GeoJSON (RFC 7946) in, three things out: the features reduced to what a map
 * needs, a list of problems with where they are, and the arithmetic that puts
 * longitude and latitude on a canvas and finds the feature under a pointer.
 * Drawing itself is left to Tool.tsx.
 */

export type Lonlat = [number, number];

export type Shapes = {
  points: Lonlat[];
  lines: Lonlat[][];
  /** Each polygon is its rings: the outer one first, then any holes. */
  polygons: Lonlat[][][];
};

export type Feature = {
  index: number;
  /** The geometry type, or null for a feature without geometry. */
  geometryType: string | null;
  shapes: Shapes;
  /** Properties as label and text, in document order. Kept as pairs so any key is safe. */
  properties: [string, string][];
  id: string | null;
  /** A human name for the feature, from a name-like property, if it has one. */
  label: string | null;
  vertices: number;
};

export type Severity = 'error' | 'warning';

export type Issue = { severity: Severity; path: string; message: string };

export type BBox = [minLon: number, minLat: number, maxLon: number, maxLat: number];

export type Parsed = {
  rootType: string;
  features: Feature[];
  issues: Issue[];
  /** All problems found, including those beyond the ones kept in `issues`. */
  errorCount: number;
  warningCount: number;
  bbox: BBox | null;
  /** Feature count per geometry type, in order of first appearance. */
  types: [string, number][];
  vertices: number;
  propertyKeys: string[];
};

export const MAX_ISSUES = 200;
const MAX_COLLECTION_DEPTH = 16;
const MAX_VALUE_CHARS = 500;
// Matched without regard to case.
const LABEL_KEYS = ['name', 'title', 'label', 'id'];

const GEOMETRY_TYPES = new Set([
  'Point',
  'MultiPoint',
  'LineString',
  'MultiLineString',
  'Polygon',
  'MultiPolygon',
  'GeometryCollection',
]);

type Json = unknown;

function isObject(value: Json): value is Record<string, Json> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function own(object: Record<string, Json>, key: string): Json {
  return Object.prototype.hasOwnProperty.call(object, key) ? object[key] : undefined;
}

function has(object: Record<string, Json>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

class Collector {
  issues: Issue[] = [];
  errors = 0;
  warnings = 0;
  add(severity: Severity, path: string, message: string) {
    if (severity === 'error') this.errors++;
    else this.warnings++;
    if (this.issues.length < MAX_ISSUES) this.issues.push({ severity, path, message });
  }
}

/** What the walk of one feature's geometry learns, beyond its shapes. */
type GeometryState = {
  shapes: Shapes;
  vertices: number;
  outOfRange: boolean;
  extraDimensions: boolean;
  winding: boolean;
};

function readPosition(value: Json, path: string, issues: Collector, state: GeometryState) {
  if (!Array.isArray(value) || value.length < 2) {
    issues.add('error', path, s.badPosition);
    return null;
  }
  for (const n of value) {
    if (typeof n !== 'number' || !Number.isFinite(n)) {
      issues.add('error', path, s.badPosition);
      return null;
    }
  }
  const lon = value[0] as number;
  const lat = value[1] as number;
  if (value.length > 3) state.extraDimensions = true;
  if (lon < -180 || lon > 180 || lat < -90 || lat > 90) state.outOfRange = true;
  state.vertices++;
  return [lon, lat] as Lonlat;
}

function readPositions(
  value: Json,
  path: string,
  issues: Collector,
  state: GeometryState,
): Lonlat[] | null {
  if (!Array.isArray(value)) {
    issues.add('error', path, s.notArrayOfPositions);
    return null;
  }
  const out: Lonlat[] = [];
  value.forEach((item, i) => {
    const position = readPosition(item, code`${path}[${i}]`, issues, state);
    if (position) out.push(position);
  });
  return out;
}

/** Twice the signed area in longitude and latitude: positive is counterclockwise. */
export function signedArea(ring: readonly Lonlat[]): number {
  let total = 0;
  for (let i = 0; i + 1 < ring.length; i++) {
    const a = ring[i] as Lonlat;
    const b = ring[i + 1] as Lonlat;
    total += a[0] * b[1] - b[0] * a[1];
  }
  return total;
}

function readLine(value: Json, path: string, issues: Collector, state: GeometryState) {
  const line = readPositions(value, path, issues, state);
  if (!line) return null;
  if (Array.isArray(value) && value.length < 2) issues.add('error', path, s.shortLine);
  return line;
}

function readPolygon(value: Json, path: string, issues: Collector, state: GeometryState) {
  if (!Array.isArray(value)) {
    issues.add('error', path, s.notArrayOfRings);
    return null;
  }
  if (value.length === 0) issues.add('warning', path, s.emptyPolygon);
  const rings: Lonlat[][] = [];
  value.forEach((item, r) => {
    const ringPath = code`${path}[${r}]`;
    const ring = readPositions(item, ringPath, issues, state);
    if (!ring) return;
    if (Array.isArray(item) && item.length < 4) {
      issues.add('error', ringPath, s.shortRing);
    } else if (ring.length >= 2) {
      const first = ring[0] as Lonlat;
      const last = ring[ring.length - 1] as Lonlat;
      if (first[0] !== last[0] || first[1] !== last[1]) {
        issues.add('error', ringPath, s.openRing);
      } else {
        const area = signedArea(ring);
        // The outer ring should run counterclockwise and holes clockwise.
        if ((r === 0 && area < 0) || (r > 0 && area > 0)) state.winding = true;
      }
    }
    rings.push(ring);
  });
  return rings;
}

function readGeometry(
  value: Json,
  path: string,
  issues: Collector,
  state: GeometryState,
  depth: number,
): string | null {
  if (!isObject(value)) {
    issues.add('error', path, s.geometryNotObject);
    return null;
  }
  const type = own(value, 'type');
  if (typeof type !== 'string' || !GEOMETRY_TYPES.has(type)) {
    issues.add('error', path, s.unknownGeometry(typeof type === 'string' ? type : ''));
    return null;
  }
  if (has(value, 'crs')) issues.add('warning', path, s.crsMember);

  if (type === 'GeometryCollection') {
    const geometries = own(value, 'geometries');
    if (!Array.isArray(geometries)) {
      issues.add('error', code`${path}.geometries`, s.noGeometries);
      return type;
    }
    if (depth > 0) issues.add('warning', path, s.nestedCollection);
    if (depth >= MAX_COLLECTION_DEPTH) {
      issues.add('error', path, s.tooDeep);
      return type;
    }
    geometries.forEach((child, i) =>
      readGeometry(child, code`${path}.geometries[${i}]`, issues, state, depth + 1),
    );
    return type;
  }

  const coordsPath = code`${path}.coordinates`;
  if (!has(value, 'coordinates')) {
    issues.add('error', coordsPath, s.noCoordinates);
    return type;
  }
  const coords = own(value, 'coordinates');
  const { shapes } = state;
  switch (type) {
    case 'Point': {
      const point = readPosition(coords, coordsPath, issues, state);
      if (point) shapes.points.push(point);
      break;
    }
    case 'MultiPoint': {
      const points = readPositions(coords, coordsPath, issues, state);
      // One push per point: spreading a large array as arguments overflows the stack.
      if (points) for (const point of points) shapes.points.push(point);
      break;
    }
    case 'LineString': {
      const line = readLine(coords, coordsPath, issues, state);
      if (line) shapes.lines.push(line);
      break;
    }
    case 'MultiLineString': {
      if (!Array.isArray(coords)) {
        issues.add('error', coordsPath, s.notArrayOfLines);
        break;
      }
      coords.forEach((item, i) => {
        const line = readLine(item, code`${coordsPath}[${i}]`, issues, state);
        if (line) shapes.lines.push(line);
      });
      break;
    }
    case 'Polygon': {
      const polygon = readPolygon(coords, coordsPath, issues, state);
      if (polygon) shapes.polygons.push(polygon);
      break;
    }
    default: {
      if (!Array.isArray(coords)) {
        issues.add('error', coordsPath, s.notArrayOfPolygons);
        break;
      }
      coords.forEach((item, i) => {
        const polygon = readPolygon(item, code`${coordsPath}[${i}]`, issues, state);
        if (polygon) shapes.polygons.push(polygon);
      });
    }
  }
  return type;
}

function describeValue(value: Json): string {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const chars = Array.from(text ?? '');
  return chars.length > MAX_VALUE_CHARS
    ? `${chars.slice(0, MAX_VALUE_CHARS).join('')}…`
    : (text ?? '');
}

function readFeature(
  value: Json,
  index: number,
  path: string,
  issues: Collector,
  keys: Set<string>,
): Feature | null {
  if (!isObject(value) || own(value, 'type') !== 'Feature') {
    issues.add('error', path, s.notFeature);
    return null;
  }
  const state: GeometryState = {
    shapes: { points: [], lines: [], polygons: [] },
    vertices: 0,
    outOfRange: false,
    extraDimensions: false,
    winding: false,
  };
  let geometryType: string | null = null;
  if (!has(value, 'geometry')) {
    issues.add('error', path, s.noGeometryMember);
  } else {
    const geometry = own(value, 'geometry');
    if (geometry !== null) {
      geometryType = readGeometry(geometry, code`${path}.geometry`, issues, state, 0);
    }
  }
  if (state.outOfRange) issues.add('warning', path, s.outOfRange);
  if (state.extraDimensions) issues.add('warning', path, s.extraDimensions);
  if (state.winding) issues.add('warning', path, s.winding);

  const properties: [string, string][] = [];
  if (!has(value, 'properties')) {
    issues.add('warning', path, s.noProperties);
  } else {
    const props = own(value, 'properties');
    if (isObject(props)) {
      for (const key of Object.keys(props)) {
        keys.add(key);
        properties.push([key, describeValue(props[key])]);
      }
    } else if (props !== null) {
      issues.add('error', code`${path}.properties`, s.propertiesNotObject);
    }
  }

  let id: string | null = null;
  if (has(value, 'id')) {
    const raw = own(value, 'id');
    if (typeof raw === 'string' || (typeof raw === 'number' && Number.isFinite(raw))) {
      id = String(raw);
    } else {
      issues.add('error', code`${path}.id`, s.badId);
    }
  }
  let label: string | null = null;
  for (const key of LABEL_KEYS) {
    const found = properties.find(([k]) => k.toLowerCase() === key);
    if (found && found[1]) {
      label = found[1];
      break;
    }
  }
  return {
    index,
    geometryType,
    shapes: state.shapes,
    properties,
    id,
    label: label ?? id,
    vertices: state.vertices,
  };
}

function bboxOf(features: readonly Feature[]): BBox | null {
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  const take = ([lon, lat]: Lonlat) => {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  };
  for (const feature of features) {
    feature.shapes.points.forEach(take);
    for (const line of feature.shapes.lines) line.forEach(take);
    for (const polygon of feature.shapes.polygons) for (const ring of polygon) ring.forEach(take);
  }
  return Number.isFinite(minLon) ? [minLon, minLat, maxLon, maxLat] : null;
}

/** Reads and checks a GeoJSON text. Throws only when there is nothing to show at all. */
export function parseGeoJson(text: string): Parsed {
  if (!text.trim()) throw new ToolError(s.emptyInput);
  let root: Json;
  try {
    root = JSON.parse(text);
  } catch (error) {
    throw new ToolError(s.notJson, {
      detail: error instanceof Error ? error.message : undefined,
    });
  }
  if (!isObject(root)) throw new ToolError(s.notObject);
  const rootType = own(root, 'type');
  if (typeof rootType !== 'string') throw new ToolError(s.noType);

  const issues = new Collector();
  const keys = new Set<string>();
  const features: Feature[] = [];
  if (has(root, 'crs')) issues.add('warning', '', s.crsMember);

  if (rootType === 'FeatureCollection') {
    const list = own(root, 'features');
    if (!Array.isArray(list)) throw new ToolError(s.noFeaturesArray);
    list.forEach((item, i) => {
      const feature = readFeature(item, i, code`features[${i}]`, issues, keys);
      if (feature) features.push(feature);
    });
  } else if (rootType === 'Feature') {
    const feature = readFeature(root, 0, '', issues, keys);
    if (feature) features.push(feature);
  } else if (GEOMETRY_TYPES.has(rootType)) {
    const state: GeometryState = {
      shapes: { points: [], lines: [], polygons: [] },
      vertices: 0,
      outOfRange: false,
      extraDimensions: false,
      winding: false,
    };
    readGeometry(root, '', issues, state, 0);
    if (state.outOfRange) issues.add('warning', '', s.outOfRange);
    if (state.extraDimensions) issues.add('warning', '', s.extraDimensions);
    if (state.winding) issues.add('warning', '', s.winding);
    features.push({
      index: 0,
      geometryType: rootType,
      shapes: state.shapes,
      properties: [],
      id: null,
      label: null,
      vertices: state.vertices,
    });
  } else {
    throw new ToolError(s.unknownRoot(rootType));
  }

  const types = new Map<string, number>();
  let vertices = 0;
  for (const feature of features) {
    const type = feature.geometryType ?? s.noGeometry;
    types.set(type, (types.get(type) ?? 0) + 1);
    vertices += feature.vertices;
  }
  return {
    rootType,
    features,
    issues: issues.issues,
    errorCount: issues.errors,
    warningCount: issues.warnings,
    bbox: bboxOf(features),
    types: [...types.entries()],
    vertices,
    propertyKeys: [...keys],
  };
}

// ---------------------------------------------------------------------------
// Projection and hit testing

export type View = {
  width: number;
  height: number;
  /** Horizontal stretch: cos of the middle latitude, so shapes keep their proportions there. */
  k: number;
  scale: number;
  centerX: number;
  centerY: number;
};

/** A plain equirectangular view that fits the box into the canvas with a margin. */
export function fitView(bbox: BBox, width: number, height: number, margin = 24): View {
  let [minLon, minLat, maxLon, maxLat] = bbox;
  // A single point, or a line along one axis, still needs some extent to fit.
  const pad = 0.005;
  if (maxLon - minLon < pad) {
    minLon -= pad;
    maxLon += pad;
  }
  if (maxLat - minLat < pad) {
    minLat -= pad;
    maxLat += pad;
  }
  const midLat = Math.max(-85, Math.min(85, (minLat + maxLat) / 2));
  const k = Math.max(0.1, Math.cos((midLat * Math.PI) / 180));
  const spanX = (maxLon - minLon) * k;
  const spanY = maxLat - minLat;
  const usableW = Math.max(1, width - 2 * margin);
  const usableH = Math.max(1, height - 2 * margin);
  const scale = Math.min(usableW / spanX, usableH / spanY);
  return {
    width,
    height,
    k,
    scale,
    centerX: ((minLon + maxLon) / 2) * k,
    centerY: (minLat + maxLat) / 2,
  };
}

export function project(view: View, [lon, lat]: Lonlat): [number, number] {
  return [
    view.width / 2 + (lon * view.k - view.centerX) * view.scale,
    view.height / 2 - (lat - view.centerY) * view.scale,
  ];
}

export function unproject(view: View, x: number, y: number): Lonlat {
  return [
    ((x - view.width / 2) / view.scale + view.centerX) / view.k,
    view.centerY - (y - view.height / 2) / view.scale,
  ];
}

export type ScreenFeature = {
  index: number;
  points: [number, number][];
  lines: [number, number][][];
  polygons: [number, number][][][];
};

export function projectFeatures(view: View, features: readonly Feature[]): ScreenFeature[] {
  const p = (position: Lonlat) => project(view, position);
  return features.map((feature) => ({
    index: feature.index,
    points: feature.shapes.points.map(p),
    lines: feature.shapes.lines.map((line) => line.map(p)),
    polygons: feature.shapes.polygons.map((polygon) => polygon.map((ring) => ring.map(p))),
  }));
}

function segmentDistance(
  x: number,
  y: number,
  [ax, ay]: [number, number],
  [bx, by]: [number, number],
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

/** Even-odd rule over all rings, so holes are not part of the polygon. */
export function insidePolygon(x: number, y: number, rings: readonly [number, number][][]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i] as [number, number];
      const [xj, yj] = ring[j] as [number, number];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/**
 * The feature under a point of the canvas, or null. Points win over lines and
 * lines over polygon areas, since they are drawn on top and harder to hit; among
 * equals the one drawn last (on top) wins.
 */
export function hitTest(
  scene: readonly ScreenFeature[],
  x: number,
  y: number,
  tolerance: number,
): number | null {
  for (let i = scene.length - 1; i >= 0; i--) {
    const feature = scene[i] as ScreenFeature;
    for (const [px, py] of feature.points) {
      if (Math.hypot(px - x, py - y) <= tolerance + 4) return feature.index;
    }
  }
  for (let i = scene.length - 1; i >= 0; i--) {
    const feature = scene[i] as ScreenFeature;
    const edges = [...feature.lines, ...feature.polygons.flat()];
    for (const path of edges) {
      for (let j = 0; j + 1 < path.length; j++) {
        if (
          segmentDistance(x, y, path[j] as [number, number], path[j + 1] as [number, number]) <=
          tolerance
        ) {
          return feature.index;
        }
      }
    }
  }
  for (let i = scene.length - 1; i >= 0; i--) {
    const feature = scene[i] as ScreenFeature;
    if (feature.polygons.some((rings) => insidePolygon(x, y, rings))) return feature.index;
  }
  return null;
}

/** A step for grid lines that gives a handful of lines across the span. */
export function gridStep(span: number): number {
  const target = Math.max(span / 5, 1e-9);
  const power = 10 ** Math.floor(Math.log10(target));
  for (const multiple of [1, 2, 5, 10]) {
    if (multiple * power >= target) return multiple * power;
  }
  return 10 * power;
}

export type Graticule = {
  meridians: { x: number; label: string }[];
  parallels: { y: number; label: string }[];
};

// A grid step gives about five to ten lines; this is far more than that.
const MAX_GRID_LINES = 64;

/** Longitude and latitude lines across the visible area, for a sense of place and scale. */
export function graticule(view: View): Graticule {
  const [west, north] = unproject(view, 0, 0);
  const [east, south] = unproject(view, view.width, view.height);
  const lonStep = gridStep(east - west);
  const latStep = gridStep(north - south);
  const digits = (step: number) => Math.max(0, -Math.floor(Math.log10(step)));
  // Far out-of-range coordinates can make a step too small to change the value
  // at all, so the loops are also capped by count.
  const meridians: Graticule['meridians'] = [];
  for (
    let lon = Math.ceil(west / lonStep) * lonStep;
    lon <= east && meridians.length < MAX_GRID_LINES;
    lon += lonStep
  ) {
    meridians.push({
      x: project(view, [lon, 0])[0],
      label: formatDegrees(lon, digits(lonStep), 'lon'),
    });
  }
  const parallels: Graticule['parallels'] = [];
  for (
    let lat = Math.ceil(south / latStep) * latStep;
    lat <= north && parallels.length < MAX_GRID_LINES;
    lat += latStep
  ) {
    parallels.push({
      y: project(view, [0, lat])[1],
      label: formatDegrees(lat, digits(latStep), 'lat'),
    });
  }
  return { meridians, parallels };
}

export function formatDegrees(value: number, digits: number, axis: 'lon' | 'lat'): string {
  const rounded = Number(value.toFixed(digits));
  const magnitude = formatNumber(Math.abs(rounded), digits);
  if (rounded === 0) return s.degrees(magnitude);
  if (axis === 'lon') return rounded > 0 ? s.east(magnitude) : s.west(magnitude);
  return rounded > 0 ? s.north(magnitude) : s.south(magnitude);
}

// ---------------------------------------------------------------------------
// Readouts

export function summaryReadout(parsed: Parsed): Readout {
  const sections: ReadoutSection[] = [];
  const { bbox } = parsed;
  sections.push({
    kind: 'stats',
    stats: [
      { label: s.features, value: formatNumber(parsed.features.length, 0) },
      { label: s.vertices, value: formatNumber(parsed.vertices, 0) },
      { label: s.errors, value: formatNumber(parsed.errorCount, 0) },
      { label: s.warnings, value: formatNumber(parsed.warningCount, 0) },
    ],
  });
  sections.push({
    kind: 'rows',
    title: s.contents,
    rows: [
      { label: s.rootType, value: parsed.rootType, mono: true },
      ...parsed.types.map(([type, count]) => ({
        label: type,
        value: formatNumber(count, 0),
        mono: true,
      })),
      {
        label: s.bbox,
        value: bbox ? bbox.map((n) => formatNumber(n, 6)).join(', ') : s.none,
        mono: true,
        copy: Boolean(bbox),
        hint: bbox ? s.bboxHint : undefined,
      },
      {
        label: s.propertyKeys,
        value: parsed.propertyKeys.length ? parsed.propertyKeys.slice(0, 40).join(', ') : s.none,
        mono: parsed.propertyKeys.length > 0,
      },
    ],
  });
  if (parsed.issues.length > 0) {
    sections.push({
      kind: 'table',
      title: s.problems,
      columns: [s.colSeverity, s.colWhere, s.colProblem],
      rows: parsed.issues.map((issue) => [
        issue.severity === 'error' ? s.error : s.warning,
        issue.path || s.root,
        issue.message,
      ]),
    });
    const total = parsed.errorCount + parsed.warningCount;
    if (total > parsed.issues.length) {
      sections.push({
        kind: 'note',
        tone: 'info',
        text: s.moreProblems(parsed.issues.length, total),
      });
    }
  }
  sections.push({ kind: 'note', tone: 'info', text: s.scope });
  const summary: Readout['summary'] =
    parsed.errorCount > 0
      ? { tone: 'danger', text: s.summaryErrors(parsed.features.length, parsed.errorCount) }
      : parsed.warningCount > 0
        ? { tone: 'warn', text: s.summaryWarnings(parsed.features.length, parsed.warningCount) }
        : { tone: 'ok', text: s.summaryValid(parsed.features.length) };
  return { summary, sections };
}

export function featureReadout(feature: Feature): Readout {
  const rows = feature.properties.map(([key, value]) => ({ label: key, value, mono: true }));
  return {
    sections: [
      {
        kind: 'rows',
        rows: [
          { label: s.geometry, value: feature.geometryType ?? s.noGeometry },
          { label: s.vertices, value: formatNumber(feature.vertices, 0), mono: true },
          ...(feature.id !== null ? [{ label: s.featureId, value: feature.id, mono: true }] : []),
        ],
      },
      rows.length > 0
        ? { kind: 'rows', title: s.properties, rows }
        : { kind: 'note', tone: 'neutral', text: s.noPropertiesShown },
    ],
  };
}
