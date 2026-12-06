import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/geojson-viewer', {
  inputTitle: 'GeoJSON',
  inputLabel: 'GeoJSON text',
  inputPlaceholder: 'Paste GeoJSON here, or drop a .geojson or .json file',
  dropFile: 'Drop a GeoJSON file',
  loadSample: 'Load a sample',
  clear: 'Clear',
  fileLoaded: (name: string, size: string) => `${name} (${size})`,
  unreadable: (name: string) => `${name} could not be read as text.`,
  mapTitle: 'Map',
  checkTitle: 'Check',
  emptyTitle: 'Nothing to show yet',
  emptyHint: 'Paste GeoJSON or drop a file to draw its features and check them against RFC 7946.',
  nothingToDraw: 'There are no coordinates to draw.',
  mapAlt: (count: number) =>
    `A map of ${pluralize(count, 'feature')} drawn on a longitude and latitude grid. Use the previous and next buttons to read each feature’s properties.`,
  previous: 'Previous feature',
  next: 'Next feature',
  pointerHint: 'Point at a feature, or tap it, to see its properties.',
  featureOf: (n: number, total: number) =>
    `Feature ${formatNumber(n, 0)} of ${formatNumber(total, 0)}`,
  featureNamed: (n: number, total: number, label: string) =>
    `Feature ${formatNumber(n, 0)} of ${formatNumber(total, 0)}: ${label}`,
  noneSelected: 'No feature selected.',

  emptyInput: 'Paste or drop some GeoJSON to view.',
  notJson: 'This is not valid JSON, so it cannot be GeoJSON.',
  notObject: 'GeoJSON must be a JSON object with a "type" member, not an array or a single value.',
  noType: 'The object has no "type" member, so it is not GeoJSON.',
  unknownRoot: (type: string) =>
    `“${type}” is not a GeoJSON type. Expected FeatureCollection, Feature or a geometry such as Polygon.`,
  noFeaturesArray: 'This FeatureCollection has no "features" array.',

  badPosition:
    'A position must be an array of at least two finite numbers: longitude, then latitude.',
  notArrayOfPositions: 'Expected an array of positions.',
  notArrayOfLines: 'Expected an array of line coordinates.',
  notArrayOfRings: 'Expected an array of linear rings.',
  notArrayOfPolygons: 'Expected an array of polygon coordinates.',
  shortLine: 'A LineString needs at least two positions.',
  shortRing: 'A polygon ring needs at least four positions.',
  openRing: 'This polygon ring is not closed: its last position must equal its first.',
  emptyPolygon: 'This polygon has no rings.',
  geometryNotObject: 'The geometry must be an object or null.',
  unknownGeometry: (type: string) =>
    type ? `“${type}” is not a GeoJSON geometry type.` : 'The geometry has no "type" member.',
  noGeometries: 'A GeometryCollection needs a "geometries" array.',
  nestedCollection:
    'GeometryCollections nested inside each other should be avoided (RFC 7946, 3.1.8).',
  tooDeep: 'GeometryCollections are nested too deeply to read.',
  noCoordinates: 'This geometry has no "coordinates" member.',
  crsMember:
    'The "crs" member was removed in RFC 7946. Coordinates are read as WGS 84 longitude and latitude regardless.',
  notFeature: 'Each item in "features" must be an object with "type": "Feature".',
  noGeometryMember: 'A Feature must have a "geometry" member (it may be null).',
  noProperties: 'A Feature should have a "properties" member (it may be null).',
  propertiesNotObject: '"properties" must be an object or null.',
  badId: 'A feature "id" must be a string or a number.',
  outOfRange:
    'Some coordinates are outside longitude −180 to 180 or latitude −90 to 90. They may be in a projected system; GeoJSON uses WGS 84 degrees.',
  extraDimensions:
    'Some positions have more than three numbers. Only longitude, latitude and altitude are expected.',
  winding:
    'A polygon ring runs the opposite way to RFC 7946: outer rings counterclockwise, holes clockwise. Most software accepts this anyway.',

  features: 'Features',
  vertices: 'Vertices',
  errors: 'Errors',
  warnings: 'Warnings',
  contents: 'Contents',
  rootType: 'Top-level type',
  bbox: 'Bounding box',
  bboxHint: 'West, south, east, north, in degrees.',
  none: 'None',
  propertyKeys: 'Property names',
  problems: 'Problems',
  colSeverity: 'Severity',
  colWhere: 'Where',
  colProblem: 'Problem',
  error: 'Error',
  warning: 'Warning',
  root: '(top level)',
  moreProblems: (shown: number, total: number) =>
    `The first ${formatNumber(shown, 0)} of ${formatNumber(total, 0)} problems are listed.`,
  scope:
    'Checked: the structure and types of RFC 7946, closed rings, coordinate ranges and ring direction. Not checked: self-intersecting polygons.',
  summaryValid: (count: number) => `Valid GeoJSON with ${pluralize(count, 'feature')}.`,
  summaryWarnings: (count: number, warnings: number) =>
    `${pluralize(count, 'feature')}, readable, with ${pluralize(warnings, 'warning')}.`,
  summaryErrors: (count: number, errors: number) =>
    `${pluralize(errors, 'error')} found. ${pluralize(count, 'feature')} could be read.`,
  noGeometry: 'No geometry',

  geometry: 'Geometry',
  featureId: 'id',
  properties: 'Properties',
  noPropertiesShown: 'This feature has no properties.',

  degrees: (value: string) => `${value}°`,
  east: (value: string) => `${value}° E`,
  west: (value: string) => `${value}° W`,
  north: (value: string) => `${value}° N`,
  south: (value: string) => `${value}° S`,

  sample: `{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "properties": { "name": "Riverside Park", "area_ha": 12.4, "dogs_allowed": true },
      "geometry": {
        "type": "Polygon",
        "coordinates": [[[-0.1302, 51.5021], [-0.1238, 51.5019], [-0.1235, 51.5058], [-0.1299, 51.5062], [-0.1302, 51.5021]]]
      }
    },
    {
      "type": "Feature",
      "properties": { "name": "Cycle route 4", "surface": "asphalt", "length_km": 1.3 },
      "geometry": {
        "type": "LineString",
        "coordinates": [[-0.1352, 51.4998], [-0.1311, 51.5004], [-0.1269, 51.5008], [-0.1221, 51.5031], [-0.1187, 51.5049]]
      }
    },
    {
      "type": "Feature",
      "id": "cafe-17",
      "properties": { "name": "Kiosk café", "opening_hours": "Mo-Su 08:00-18:00" },
      "geometry": { "type": "Point", "coordinates": [-0.1268, 51.5040] }
    },
    {
      "type": "Feature",
      "properties": { "name": "Bike racks", "capacity": 24 },
      "geometry": { "type": "MultiPoint", "coordinates": [[-0.1245, 51.5025], [-0.1290, 51.5055]] }
    }
  ]
}`,
});
