import { parseXml, type XmlElement } from '@/engines/xml-markup';
import { ToolError } from '@/lib/errors';
import type { Options, OutputFormat, PrecisionChoice } from './options';
import { s } from './strings';

export type SourceFormat = 'gpx' | 'kml' | 'geojson';

/** [lon, lat] or [lon, lat, elevationMeters] */
export type Position = [number, number] | [number, number, number];

export type GeoGeometry =
  | { type: 'Point'; coordinates: Position }
  | { type: 'MultiPoint'; coordinates: Position[] }
  | { type: 'LineString'; coordinates: Position[] }
  | { type: 'MultiLineString'; coordinates: Position[][] }
  | { type: 'Polygon'; coordinates: Position[][] }
  | { type: 'MultiPolygon'; coordinates: Position[][][] };

export interface GeoFeature {
  type: 'Feature';
  properties: Record<string, unknown>;
  geometry: GeoGeometry;
  /** Parallel timestamps (ISO strings) for track points when imported from GPX/KML. */
  coordTimes?: string[] | string[][];
}

export interface GeoFeatureCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

export type BBox = [minLon: number, minLat: number, maxLon: number, maxLat: number];

export interface GeoStats {
  featureCount: number;
  pointFeatures: number;
  lineFeatures: number;
  polygonFeatures: number;
  vertexCount: number;
  distanceKm: number;
  distanceMiles: number;
  elevationGainM: number | null;
  elevationLossM: number | null;
  hasElevation: boolean;
  bbox: BBox | null;
}

export interface ConversionResult {
  sourceFormat: SourceFormat;
  targetFormat: OutputFormat;
  collection: GeoFeatureCollection;
  output: string;
  extension: string;
  mimeType: string;
  stats: GeoStats;
  convertedPolygonsToTracks: boolean;
}

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/* ------------------------------------------------------------------------ */
/* Helpers                                                                   */
/* ------------------------------------------------------------------------ */

function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function roundCoord(value: number, precision: PrecisionChoice): number {
  if (precision === 'full') return value;
  const digits = Number(precision);
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function normalizePosition(
  pos: Position,
  precision: PrecisionChoice,
  includeElevation: boolean,
): Position {
  const lon = roundCoord(pos[0], precision);
  const lat = roundCoord(pos[1], precision);
  if (includeElevation && pos.length === 3 && Number.isFinite(pos[2])) {
    return [lon, lat, Math.round(pos[2] * 100) / 100];
  }
  return [lon, lat];
}

function transformGeometry(
  geometry: GeoGeometry,
  precision: PrecisionChoice,
  includeElevation: boolean,
): GeoGeometry {
  const mapPos = (p: Position) => normalizePosition(p, precision, includeElevation);
  switch (geometry.type) {
    case 'Point':
      return { type: 'Point', coordinates: mapPos(geometry.coordinates) };
    case 'MultiPoint':
      return { type: 'MultiPoint', coordinates: geometry.coordinates.map(mapPos) };
    case 'LineString':
      return { type: 'LineString', coordinates: geometry.coordinates.map(mapPos) };
    case 'MultiLineString':
      return {
        type: 'MultiLineString',
        coordinates: geometry.coordinates.map((line) => line.map(mapPos)),
      };
    case 'Polygon':
      return {
        type: 'Polygon',
        coordinates: geometry.coordinates.map((ring) => ring.map(mapPos)),
      };
    case 'MultiPolygon':
      return {
        type: 'MultiPolygon',
        coordinates: geometry.coordinates.map((poly) => poly.map((ring) => ring.map(mapPos))),
      };
  }
}

/* ------------------------------------------------------------------------ */
/* Format detection                                                          */
/* ------------------------------------------------------------------------ */

export function detectSourceFormat(text: string): SourceFormat | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return 'geojson';
  }
  if (trimmed.startsWith('<')) {
    if (/<gpx[\s>]/i.test(trimmed)) return 'gpx';
    if (/<kml[\s>]/i.test(trimmed)) return 'kml';
  }
  return null;
}

/* ------------------------------------------------------------------------ */
/* Parsers                                                                   */
/* ------------------------------------------------------------------------ */

function parsePositionTuple(raw: unknown): Position | null {
  if (!Array.isArray(raw) || raw.length < 2) return null;
  const lon = Number(raw[0]);
  const lat = Number(raw[1]);
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  if (lon < -180 || lon > 180 || lat < -90 || lat > 90) return null;
  if (raw.length >= 3 && raw[2] !== null && raw[2] !== undefined) {
    const ele = Number(raw[2]);
    if (Number.isFinite(ele)) return [lon, lat, ele];
  }
  return [lon, lat];
}

function parseGeoJsonGeometry(raw: unknown): GeoGeometry[] {
  if (!isObject(raw) || typeof raw.type !== 'string') return [];
  const type = raw.type;
  if (type === 'GeometryCollection') {
    const geoms = Array.isArray(raw.geometries) ? raw.geometries : [];
    return geoms.flatMap((g) => parseGeoJsonGeometry(g));
  }
  const coords = raw.coordinates;
  if (type === 'Point') {
    const p = parsePositionTuple(coords);
    return p ? [{ type: 'Point', coordinates: p }] : [];
  }
  if (type === 'MultiPoint' && Array.isArray(coords)) {
    const pts = coords.map(parsePositionTuple).filter((p): p is Position => p !== null);
    return pts.length > 0 ? [{ type: 'MultiPoint', coordinates: pts }] : [];
  }
  if (type === 'LineString' && Array.isArray(coords)) {
    const pts = coords.map(parsePositionTuple).filter((p): p is Position => p !== null);
    return pts.length > 0 ? [{ type: 'LineString', coordinates: pts }] : [];
  }
  if (type === 'MultiLineString' && Array.isArray(coords)) {
    const lines = coords
      .filter(Array.isArray)
      .map((line) => line.map(parsePositionTuple).filter((p): p is Position => p !== null))
      .filter((line) => line.length > 0);
    return lines.length > 0 ? [{ type: 'MultiLineString', coordinates: lines }] : [];
  }
  if (type === 'Polygon' && Array.isArray(coords)) {
    const rings = coords
      .filter(Array.isArray)
      .map((ring) => ring.map(parsePositionTuple).filter((p): p is Position => p !== null))
      .filter((ring) => ring.length > 0);
    return rings.length > 0 ? [{ type: 'Polygon', coordinates: rings }] : [];
  }
  if (type === 'MultiPolygon' && Array.isArray(coords)) {
    const polys = coords
      .filter(Array.isArray)
      .map((poly) =>
        poly
          .filter(Array.isArray)
          .map((ring) => ring.map(parsePositionTuple).filter((p): p is Position => p !== null))
          .filter((ring) => ring.length > 0),
      )
      .filter((poly) => poly.length > 0);
    return polys.length > 0 ? [{ type: 'MultiPolygon', coordinates: polys }] : [];
  }
  return [];
}

function parseGeoJson(text: string): GeoFeatureCollection {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ToolError(s.errorInvalidJson);
  }
  if (!isObject(parsed) || typeof parsed.type !== 'string') {
    throw new ToolError(s.errorInvalidGeoJson);
  }

  const features: GeoFeature[] = [];
  const pushFeature = (rawFeature: unknown) => {
    if (!isObject(rawFeature)) return;
    const props = isObject(rawFeature.properties) ? { ...rawFeature.properties } : {};
    const geoms = parseGeoJsonGeometry(rawFeature.geometry);
    for (const geometry of geoms) {
      const coordTimes = Array.isArray(props.coordTimes)
        ? (props.coordTimes as string[] | string[][])
        : undefined;
      features.push({ type: 'Feature', properties: props, geometry, coordTimes });
    }
  };

  if (parsed.type === 'FeatureCollection') {
    for (const item of asArray(parsed.features)) {
      pushFeature(item);
    }
  } else if (parsed.type === 'Feature') {
    pushFeature(parsed);
  } else {
    const geoms = parseGeoJsonGeometry(parsed);
    if (geoms.length === 0) throw new ToolError(s.errorInvalidGeoJson);
    for (const geometry of geoms) {
      features.push({ type: 'Feature', properties: {}, geometry });
    }
  }

  if (features.length === 0) {
    throw new ToolError(s.errorNoFeatures);
  }
  return { type: 'FeatureCollection', features };
}

function readGpxPoint(node: unknown): { pos: Position; time?: string } | null {
  if (!isObject(node)) return null;
  const lat = Number(node['@_lat']);
  const lon = Number(node['@_lon']);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lon < -180 || lon > 180 || lat < -90 || lat > 90) return null;
  const eleRaw = node.ele !== undefined ? Number(node.ele) : NaN;
  const pos: Position = Number.isFinite(eleRaw) ? [lon, lat, eleRaw] : [lon, lat];
  const time = typeof node.time === 'string' && node.time.trim() ? node.time.trim() : undefined;
  return { pos, time };
}

function textProp(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || undefined;
  }
  if (typeof value === 'number') return String(value);
  return undefined;
}

const XML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};
const XML_ENTITY_RE = /&(?:#(\d+)|#x([0-9a-fA-F]+)|([^\s&;]+));/g;

function decodeXmlText(raw: string): string {
  return raw.replace(XML_ENTITY_RE, (whole, dec?: string, hex?: string, name?: string) => {
    if (dec !== undefined) return String.fromCodePoint(Number.parseInt(dec, 10));
    if (hex !== undefined) return String.fromCodePoint(Number.parseInt(hex, 16));
    return name !== undefined && Object.hasOwn(XML_ENTITIES, name) ? XML_ENTITIES[name]! : whole;
  });
}

function stripXmlPrefix(name: string): string {
  const colon = name.indexOf(':');
  return colon >= 0 ? name.slice(colon + 1) : name;
}

function xmlElementToValue(element: XmlElement): unknown {
  const obj: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  const hasAttrs = element.attributes.length > 0;
  for (const attr of element.attributes) {
    obj[`@_${stripXmlPrefix(attr.name)}`] = decodeXmlText(attr.value).trim();
  }

  let hasChildElements = false;
  const textParts: string[] = [];

  for (const child of element.children) {
    if (child.kind === 'element') {
      hasChildElements = true;
      const key = stripXmlPrefix(child.name);
      const value = xmlElementToValue(child);
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        const existing = obj[key];
        if (Array.isArray(existing)) existing.push(value);
        else obj[key] = [existing, value];
      } else {
        obj[key] = value;
      }
    } else if (child.kind === 'text') {
      textParts.push(decodeXmlText(child.raw));
    } else if (child.kind === 'cdata') {
      textParts.push(child.raw.slice(9, -3));
    }
  }

  const text = textParts.join('').trim();
  if (!hasAttrs && !hasChildElements) return text;
  if (text) obj['#text'] = text;
  return obj;
}

function parseXmlDocument(text: string): Record<string, unknown> {
  const parsed = parseXml(text);
  if (!parsed.ok) {
    throw new ToolError(s.errorInvalidXml);
  }
  const root = parsed.document.root;
  const doc: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  doc[stripXmlPrefix(root.name)] = xmlElementToValue(root);
  return doc;
}

function parseGpx(text: string): GeoFeatureCollection {
  const doc = parseXmlDocument(text);
  const gpx = doc.gpx;
  if (!isObject(gpx)) throw new ToolError(s.errorUnrecognized);

  const features: GeoFeature[] = [];

  // Waypoints (<wpt>)
  for (const wpt of asArray(gpx.wpt)) {
    const pt = readGpxPoint(wpt);
    if (!pt || !isObject(wpt)) continue;
    const properties: Record<string, unknown> = {};
    const name = textProp(wpt.name);
    const desc = textProp(wpt.desc);
    const sym = textProp(wpt.sym);
    if (name) properties.name = name;
    if (desc) properties.desc = desc;
    if (sym) properties.sym = sym;
    if (pt.time) properties.time = pt.time;
    features.push({
      type: 'Feature',
      properties,
      geometry: { type: 'Point', coordinates: pt.pos },
    });
  }

  // Tracks (<trk>/<trkseg>/<trkpt>)
  for (const trk of asArray(gpx.trk)) {
    if (!isObject(trk)) continue;
    const properties: Record<string, unknown> = {};
    const name = textProp(trk.name);
    const desc = textProp(trk.desc);
    const type = textProp(trk.type);
    if (name) properties.name = name;
    if (desc) properties.desc = desc;
    if (type) properties.type = type;

    const segments: Position[][] = [];
    const segTimes: string[][] = [];
    let anyTime = false;

    for (const seg of asArray(trk.trkseg)) {
      if (!isObject(seg)) continue;
      const coords: Position[] = [];
      const times: string[] = [];
      for (const trkpt of asArray(seg.trkpt)) {
        const pt = readGpxPoint(trkpt);
        if (!pt) continue;
        coords.push(pt.pos);
        times.push(pt.time ?? '');
        if (pt.time) anyTime = true;
      }
      if (coords.length > 0) {
        segments.push(coords);
        segTimes.push(times);
      }
    }

    if (segments.length === 1) {
      if (anyTime) properties.coordTimes = segTimes[0];
      features.push({
        type: 'Feature',
        properties,
        geometry: { type: 'LineString', coordinates: segments[0]! },
        coordTimes: anyTime ? segTimes[0] : undefined,
      });
    } else if (segments.length > 1) {
      if (anyTime) properties.coordTimes = segTimes;
      features.push({
        type: 'Feature',
        properties,
        geometry: { type: 'MultiLineString', coordinates: segments },
        coordTimes: anyTime ? segTimes : undefined,
      });
    }
  }

  // Routes (<rte>/<rtept>)
  for (const rte of asArray(gpx.rte)) {
    if (!isObject(rte)) continue;
    const properties: Record<string, unknown> = {};
    const name = textProp(rte.name);
    const desc = textProp(rte.desc);
    if (name) properties.name = name;
    if (desc) properties.desc = desc;

    const coords: Position[] = [];
    for (const rtept of asArray(rte.rtept)) {
      const pt = readGpxPoint(rtept);
      if (pt) coords.push(pt.pos);
    }
    if (coords.length > 0) {
      features.push({
        type: 'Feature',
        properties,
        geometry: { type: 'LineString', coordinates: coords },
      });
    }
  }

  if (features.length === 0) throw new ToolError(s.errorNoFeatures);
  return { type: 'FeatureCollection', features };
}

function parseKmlCoordinates(raw: unknown): Position[] {
  const str = textProp(raw);
  if (!str) return [];
  const positions: Position[] = [];
  for (const token of str.split(/\s+/)) {
    const parts = token.split(',');
    if (parts.length < 2) continue;
    const lon = Number(parts[0]);
    const lat = Number(parts[1]);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    if (lon < -180 || lon > 180 || lat < -90 || lat > 90) continue;
    if (parts.length >= 3 && parts[2] !== '') {
      const ele = Number(parts[2]);
      if (Number.isFinite(ele)) {
        positions.push([lon, lat, ele]);
        continue;
      }
    }
    positions.push([lon, lat]);
  }
  return positions;
}

function extractKmlGeometries(node: Record<string, unknown>): GeoGeometry[] {
  const geoms: GeoGeometry[] = [];

  for (const pt of asArray(node.Point)) {
    if (!isObject(pt)) continue;
    const coords = parseKmlCoordinates(pt.coordinates);
    if (coords[0]) geoms.push({ type: 'Point', coordinates: coords[0] });
  }

  for (const ls of asArray(node.LineString)) {
    if (!isObject(ls)) continue;
    const coords = parseKmlCoordinates(ls.coordinates);
    if (coords.length > 0) geoms.push({ type: 'LineString', coordinates: coords });
  }

  for (const track of asArray(node.Track)) {
    if (!isObject(track)) continue;
    const coords: Position[] = [];
    for (const coordStr of asArray(track.coord)) {
      const text = textProp(coordStr);
      if (!text) continue;
      const parts = text.split(/\s+/);
      if (parts.length < 2) continue;
      const lon = Number(parts[0]);
      const lat = Number(parts[1]);
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      if (parts.length >= 3) {
        const ele = Number(parts[2]);
        if (Number.isFinite(ele)) {
          coords.push([lon, lat, ele]);
          continue;
        }
      }
      coords.push([lon, lat]);
    }
    if (coords.length > 0) geoms.push({ type: 'LineString', coordinates: coords });
  }

  for (const poly of asArray(node.Polygon)) {
    if (!isObject(poly)) continue;
    const rings: Position[][] = [];
    const outer = isObject(poly.outerBoundaryIs) ? poly.outerBoundaryIs : null;
    const outerRing = outer && isObject(outer.LinearRing) ? outer.LinearRing : null;
    if (outerRing) {
      const coords = parseKmlCoordinates(outerRing.coordinates);
      if (coords.length > 0) rings.push(coords);
    }
    for (const inner of asArray(poly.innerBoundaryIs)) {
      if (!isObject(inner) || !isObject(inner.LinearRing)) continue;
      const coords = parseKmlCoordinates(inner.LinearRing.coordinates);
      if (coords.length > 0) rings.push(coords);
    }
    if (rings.length > 0) geoms.push({ type: 'Polygon', coordinates: rings });
  }

  for (const mg of asArray(node.MultiGeometry)) {
    if (isObject(mg)) {
      geoms.push(...extractKmlGeometries(mg));
    }
  }

  return geoms;
}

function collectKmlPlacemarks(node: unknown, out: GeoFeature[]): void {
  if (!isObject(node)) return;

  for (const pm of asArray(node.Placemark)) {
    if (!isObject(pm)) continue;
    const properties: Record<string, unknown> = {};
    const name = textProp(pm.name);
    const desc = textProp(pm.description);
    if (name) properties.name = name;
    if (desc) properties.description = desc;

    if (isObject(pm.ExtendedData)) {
      for (const data of asArray(pm.ExtendedData.Data)) {
        if (!isObject(data)) continue;
        const key = textProp(data['@_name']);
        const val = textProp(data.value);
        if (key && val !== undefined) properties[key] = val;
      }
    }

    const geoms = extractKmlGeometries(pm);
    for (const geometry of geoms) {
      out.push({ type: 'Feature', properties: { ...properties }, geometry });
    }
  }

  for (const docNode of asArray(node.Document)) {
    collectKmlPlacemarks(docNode, out);
  }
  for (const folder of asArray(node.Folder)) {
    collectKmlPlacemarks(folder, out);
  }
}

function parseKml(text: string): GeoFeatureCollection {
  const doc = parseXmlDocument(text);
  const kml = doc.kml;
  if (!isObject(kml)) throw new ToolError(s.errorUnrecognized);

  const features: GeoFeature[] = [];
  collectKmlPlacemarks(kml, features);
  if (features.length === 0) throw new ToolError(s.errorNoFeatures);
  return { type: 'FeatureCollection', features };
}

/* ------------------------------------------------------------------------ */
/* Serializers                                                               */
/* ------------------------------------------------------------------------ */

function featureName(props: Record<string, unknown>, fallback: string): string {
  const candidate = props.name ?? props.title ?? props.label;
  if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  return fallback;
}

function featureDesc(props: Record<string, unknown>): string | undefined {
  const candidate = props.desc ?? props.description;
  if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  return undefined;
}

function serializeGeoJson(collection: GeoFeatureCollection, pretty: boolean): string {
  const clean = {
    type: 'FeatureCollection' as const,
    features: collection.features.map((f) => ({
      type: 'Feature' as const,
      properties: f.properties,
      geometry: f.geometry,
    })),
  };
  return JSON.stringify(clean, null, pretty ? 2 : 0);
}

function serializeGpx(
  collection: GeoFeatureCollection,
  pretty: boolean,
): { output: string; convertedPolygonsToTracks: boolean } {
  const nl = pretty ? '\n' : '';
  const indent = (n: number) => (pretty ? '  '.repeat(n) : '');
  const parts: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="GPX Converter" xmlns="http://www.topografix.com/GPX/1/1">',
  ];
  let convertedPolygonsToTracks = false;

  const writePointEl = (
    tag: string,
    pos: Position,
    level: number,
    extra: string[] = [],
  ): string => {
    const inner: string[] = [];
    if (pos.length === 3) {
      inner.push(`${indent(level + 1)}<ele>${pos[2]}</ele>`);
    }
    for (const line of extra) inner.push(line);
    if (inner.length === 0) {
      return `${indent(level)}<${tag} lat="${pos[1]}" lon="${pos[0]}"/>`;
    }
    return [
      `${indent(level)}<${tag} lat="${pos[1]}" lon="${pos[0]}">`,
      ...inner,
      `${indent(level)}</${tag}>`,
    ].join(nl);
  };

  collection.features.forEach((feature, idx) => {
    const name = featureName(feature.properties, s.defaultFeatureName(idx + 1));
    const desc = featureDesc(feature.properties);
    const geom = feature.geometry;

    if (geom.type === 'Point') {
      const extra: string[] = [`${indent(2)}<name>${escapeXml(name)}</name>`];
      if (desc) extra.push(`${indent(2)}<desc>${escapeXml(desc)}</desc>`);
      if (typeof feature.properties.time === 'string' && feature.properties.time) {
        extra.push(`${indent(2)}<time>${escapeXml(feature.properties.time)}</time>`);
      }
      parts.push(writePointEl('wpt', geom.coordinates, 1, extra));
      return;
    }

    if (geom.type === 'MultiPoint') {
      geom.coordinates.forEach((pos, ptIdx) => {
        const extra = [`${indent(2)}<name>${escapeXml(`${name} (${ptIdx + 1})`)}</name>`];
        parts.push(writePointEl('wpt', pos, 1, extra));
      });
      return;
    }

    const segments: Position[][] = [];
    const segTimes: (string[] | undefined)[] = [];

    if (geom.type === 'LineString') {
      segments.push(geom.coordinates);
      segTimes.push(
        Array.isArray(feature.coordTimes) && typeof feature.coordTimes[0] === 'string'
          ? (feature.coordTimes as string[])
          : undefined,
      );
    } else if (geom.type === 'MultiLineString') {
      geom.coordinates.forEach((line, sIdx) => {
        segments.push(line);
        const maybe = Array.isArray(feature.coordTimes) ? feature.coordTimes[sIdx] : undefined;
        segTimes.push(Array.isArray(maybe) ? maybe : undefined);
      });
    } else if (geom.type === 'Polygon') {
      convertedPolygonsToTracks = true;
      if (geom.coordinates[0]) segments.push(geom.coordinates[0]);
    } else if (geom.type === 'MultiPolygon') {
      convertedPolygonsToTracks = true;
      for (const poly of geom.coordinates) {
        if (poly[0]) segments.push(poly[0]);
      }
    }

    if (segments.length > 0) {
      const trkLines: string[] = [
        `${indent(1)}<trk>`,
        `${indent(2)}<name>${escapeXml(name)}</name>`,
      ];
      if (desc) trkLines.push(`${indent(2)}<desc>${escapeXml(desc)}</desc>`);
      segments.forEach((seg, sIdx) => {
        trkLines.push(`${indent(2)}<trkseg>`);
        const times = segTimes[sIdx];
        seg.forEach((pos, pIdx) => {
          const time = times?.[pIdx];
          const extra = time ? [`${indent(4)}<time>${escapeXml(time)}</time>`] : [];
          trkLines.push(writePointEl('trkpt', pos, 3, extra));
        });
        trkLines.push(`${indent(2)}</trkseg>`);
      });
      trkLines.push(`${indent(1)}</trk>`);
      parts.push(trkLines.join(nl));
    }
  });

  parts.push('</gpx>');
  return { output: parts.join(nl), convertedPolygonsToTracks };
}

function formatKmlCoordList(coords: Position[]): string {
  return coords
    .map((p) => (p.length === 3 ? `${p[0]},${p[1]},${p[2]}` : `${p[0]},${p[1]}`))
    .join(' ');
}

function serializeKmlGeometry(
  geom: GeoGeometry,
  indent: (n: number) => string,
  nl: string,
  level: number,
): string {
  switch (geom.type) {
    case 'Point':
      return [
        `${indent(level)}<Point>`,
        `${indent(level + 1)}<coordinates>${formatKmlCoordList([geom.coordinates])}</coordinates>`,
        `${indent(level)}</Point>`,
      ].join(nl);
    case 'MultiPoint':
      return [
        `${indent(level)}<MultiGeometry>`,
        ...geom.coordinates.map((p) =>
          serializeKmlGeometry({ type: 'Point', coordinates: p }, indent, nl, level + 1),
        ),
        `${indent(level)}</MultiGeometry>`,
      ].join(nl);
    case 'LineString':
      return [
        `${indent(level)}<LineString>`,
        `${indent(level + 1)}<coordinates>${formatKmlCoordList(geom.coordinates)}</coordinates>`,
        `${indent(level)}</LineString>`,
      ].join(nl);
    case 'MultiLineString':
      return [
        `${indent(level)}<MultiGeometry>`,
        ...geom.coordinates.map((line) =>
          serializeKmlGeometry({ type: 'LineString', coordinates: line }, indent, nl, level + 1),
        ),
        `${indent(level)}</MultiGeometry>`,
      ].join(nl);
    case 'Polygon': {
      const lines: string[] = [`${indent(level)}<Polygon>`];
      const [outer, ...inners] = geom.coordinates;
      if (outer) {
        lines.push(`${indent(level + 1)}<outerBoundaryIs>`);
        lines.push(`${indent(level + 2)}<LinearRing>`);
        lines.push(`${indent(level + 3)}<coordinates>${formatKmlCoordList(outer)}</coordinates>`);
        lines.push(`${indent(level + 2)}</LinearRing>`);
        lines.push(`${indent(level + 1)}</outerBoundaryIs>`);
      }
      for (const hole of inners) {
        lines.push(`${indent(level + 1)}<innerBoundaryIs>`);
        lines.push(`${indent(level + 2)}<LinearRing>`);
        lines.push(`${indent(level + 3)}<coordinates>${formatKmlCoordList(hole)}</coordinates>`);
        lines.push(`${indent(level + 2)}</LinearRing>`);
        lines.push(`${indent(level + 1)}</innerBoundaryIs>`);
      }
      lines.push(`${indent(level)}</Polygon>`);
      return lines.join(nl);
    }
    case 'MultiPolygon':
      return [
        `${indent(level)}<MultiGeometry>`,
        ...geom.coordinates.map((poly) =>
          serializeKmlGeometry({ type: 'Polygon', coordinates: poly }, indent, nl, level + 1),
        ),
        `${indent(level)}</MultiGeometry>`,
      ].join(nl);
  }
}

function serializeKml(collection: GeoFeatureCollection, pretty: boolean): string {
  const nl = pretty ? '\n' : '';
  const indent = (n: number) => (pretty ? '  '.repeat(n) : '');
  const parts: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<kml xmlns="http://www.opengis.net/kml/2.2">',
    `${indent(1)}<Document>`,
  ];

  collection.features.forEach((feature, idx) => {
    const name = featureName(feature.properties, s.defaultFeatureName(idx + 1));
    const desc = featureDesc(feature.properties);
    const pm: string[] = [`${indent(2)}<Placemark>`, `${indent(3)}<name>${escapeXml(name)}</name>`];
    if (desc) pm.push(`${indent(3)}<description>${escapeXml(desc)}</description>`);

    const extraEntries = Object.entries(feature.properties).filter(
      ([k, v]) =>
        k !== 'name' &&
        k !== 'desc' &&
        k !== 'description' &&
        k !== 'coordTimes' &&
        (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'),
    );
    if (extraEntries.length > 0) {
      pm.push(`${indent(3)}<ExtendedData>`);
      for (const [k, v] of extraEntries) {
        pm.push(
          `${indent(4)}<Data name="${escapeXml(k)}"><value>${escapeXml(String(v))}</value></Data>`,
        );
      }
      pm.push(`${indent(3)}</ExtendedData>`);
    }

    pm.push(serializeKmlGeometry(feature.geometry, indent, nl, 3));
    pm.push(`${indent(2)}</Placemark>`);
    parts.push(pm.join(nl));
  });

  parts.push(`${indent(1)}</Document>`);
  parts.push('</kml>');
  return parts.join(nl);
}

function serializeCsv(collection: GeoFeatureCollection): string {
  const rows: string[] = ['feature_index,name,geometry_type,latitude,longitude,elevation_m,time'];

  const emit = (idx: number, name: string, geomType: string, pos: Position, time?: string) => {
    rows.push(
      [
        String(idx + 1),
        escapeCsvCell(name),
        geomType,
        String(pos[1]),
        String(pos[0]),
        pos.length === 3 ? String(pos[2]) : '',
        escapeCsvCell(time ?? ''),
      ].join(','),
    );
  };

  collection.features.forEach((feature, idx) => {
    const name = featureName(feature.properties, s.defaultFeatureName(idx + 1));
    const g = feature.geometry;
    if (g.type === 'Point') {
      emit(
        idx,
        name,
        g.type,
        g.coordinates,
        typeof feature.properties.time === 'string' ? feature.properties.time : undefined,
      );
    } else if (g.type === 'MultiPoint') {
      for (const pos of g.coordinates) emit(idx, name, g.type, pos);
    } else if (g.type === 'LineString') {
      const times =
        Array.isArray(feature.coordTimes) && typeof feature.coordTimes[0] === 'string'
          ? (feature.coordTimes as string[])
          : undefined;
      g.coordinates.forEach((pos, pIdx) => emit(idx, name, g.type, pos, times?.[pIdx]));
    } else if (g.type === 'MultiLineString') {
      g.coordinates.forEach((line, sIdx) => {
        const times = Array.isArray(feature.coordTimes) ? feature.coordTimes[sIdx] : undefined;
        line.forEach((pos, pIdx) =>
          emit(idx, name, g.type, pos, Array.isArray(times) ? times[pIdx] : undefined),
        );
      });
    } else if (g.type === 'Polygon') {
      for (const ring of g.coordinates) {
        for (const pos of ring) emit(idx, name, g.type, pos);
      }
    } else if (g.type === 'MultiPolygon') {
      for (const poly of g.coordinates) {
        for (const ring of poly) {
          for (const pos of ring) emit(idx, name, g.type, pos);
        }
      }
    }
  });

  return rows.join('\n');
}

/* ------------------------------------------------------------------------ */
/* Geometry stats & Haversine math                                           */
/* ------------------------------------------------------------------------ */

export function haversineKm(a: Position, b: Position): number {
  const R = 6371.0088;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function computeGeoStats(collection: GeoFeatureCollection): GeoStats {
  let pointFeatures = 0;
  let lineFeatures = 0;
  let polygonFeatures = 0;
  let vertexCount = 0;
  let distanceKm = 0;
  let elevationGainM = 0;
  let elevationLossM = 0;
  let hasElevation = false;
  let hasPathElevation = false;

  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;

  const visitPos = (p: Position) => {
    vertexCount++;
    if (p[0] < minLon) minLon = p[0];
    if (p[0] > maxLon) maxLon = p[0];
    if (p[1] < minLat) minLat = p[1];
    if (p[1] > maxLat) maxLat = p[1];
    if (p.length === 3 && Number.isFinite(p[2])) hasElevation = true;
  };

  const visitLine = (line: Position[]) => {
    for (let i = 0; i < line.length; i++) {
      const cur = line[i]!;
      visitPos(cur);
      if (i > 0) {
        const prev = line[i - 1]!;
        distanceKm += haversineKm(prev, cur);
        if (prev.length === 3 && cur.length === 3) {
          hasPathElevation = true;
          const delta = cur[2] - prev[2];
          if (delta > 0) elevationGainM += delta;
          else if (delta < 0) elevationLossM += Math.abs(delta);
        }
      }
    }
  };

  for (const feature of collection.features) {
    const g = feature.geometry;
    switch (g.type) {
      case 'Point':
        pointFeatures++;
        visitPos(g.coordinates);
        break;
      case 'MultiPoint':
        pointFeatures++;
        for (const p of g.coordinates) visitPos(p);
        break;
      case 'LineString':
        lineFeatures++;
        visitLine(g.coordinates);
        break;
      case 'MultiLineString':
        lineFeatures++;
        for (const line of g.coordinates) visitLine(line);
        break;
      case 'Polygon':
        polygonFeatures++;
        for (const ring of g.coordinates) {
          for (const p of ring) visitPos(p);
        }
        break;
      case 'MultiPolygon':
        polygonFeatures++;
        for (const poly of g.coordinates) {
          for (const ring of poly) {
            for (const p of ring) visitPos(p);
          }
        }
        break;
    }
  }

  return {
    featureCount: collection.features.length,
    pointFeatures,
    lineFeatures,
    polygonFeatures,
    vertexCount,
    distanceKm,
    distanceMiles: distanceKm * 0.621371192,
    elevationGainM: hasPathElevation ? Math.round(elevationGainM) : null,
    elevationLossM: hasPathElevation ? Math.round(elevationLossM) : null,
    hasElevation,
    bbox: Number.isFinite(minLon) ? [minLon, minLat, maxLon, maxLat] : null,
  };
}

/* ------------------------------------------------------------------------ */
/* Main conversion entry point                                               */
/* ------------------------------------------------------------------------ */

export async function convertGeospatial(text: string, options: Options): Promise<ConversionResult> {
  if (!text.trim()) {
    throw new ToolError(s.errorEmpty);
  }
  const sourceFormat = detectSourceFormat(text);
  if (!sourceFormat) {
    throw new ToolError(s.errorUnrecognized);
  }

  let rawCollection: GeoFeatureCollection;
  if (sourceFormat === 'geojson') {
    rawCollection = parseGeoJson(text);
  } else if (sourceFormat === 'gpx') {
    rawCollection = parseGpx(text);
  } else {
    rawCollection = parseKml(text);
  }

  const collection: GeoFeatureCollection = {
    type: 'FeatureCollection',
    features: rawCollection.features.map((f) => ({
      ...f,
      geometry: transformGeometry(f.geometry, options.precision, options.includeElevation),
    })),
  };

  const stats = computeGeoStats(collection);

  let output = '';
  let extension = 'geojson';
  let mimeType = 'application/geo+json';
  let convertedPolygonsToTracks = false;

  if (options.targetFormat === 'geojson') {
    output = serializeGeoJson(collection, options.pretty);
    extension = 'geojson';
    mimeType = 'application/geo+json';
  } else if (options.targetFormat === 'gpx') {
    const res = serializeGpx(collection, options.pretty);
    output = res.output;
    convertedPolygonsToTracks = res.convertedPolygonsToTracks;
    extension = 'gpx';
    mimeType = 'application/gpx+xml';
  } else if (options.targetFormat === 'kml') {
    output = serializeKml(collection, options.pretty);
    extension = 'kml';
    mimeType = 'application/vnd.google-earth.kml+xml';
  } else {
    output = serializeCsv(collection);
    extension = 'csv';
    mimeType = 'text/csv';
  }

  return {
    sourceFormat,
    targetFormat: options.targetFormat,
    collection,
    output,
    extension,
    mimeType,
    stats,
    convertedPolygonsToTracks,
  };
}

export function sourceFormatLabel(format: SourceFormat): string {
  switch (format) {
    case 'gpx':
      return s.formatGpx;
    case 'kml':
      return s.formatKml;
    case 'geojson':
      return s.formatGeojson;
  }
}

export function formatDistanceKm(km: number): string {
  if (km <= 0) return s.distanceZero;
  if (km < 1) return s.distanceMeters(Math.round(km * 1000));
  return s.distanceKm(km.toFixed(2));
}

export function formatElevationMeters(meters: number): string {
  return s.elevationMeters(new Intl.NumberFormat('en-US').format(meters));
}

export function formatInt(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}
