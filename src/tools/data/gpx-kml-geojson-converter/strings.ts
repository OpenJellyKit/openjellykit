import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('data/gpx-kml-geojson-converter', {
  inputPane: 'Source data',
  outputPane: 'Output',
  previewPane: 'Offline geometry preview',
  inputLabel: 'GPX, KML, or GeoJSON input',
  outputLabel: 'Converted geospatial output',
  inputPlaceholder: 'Paste GPX, KML, or GeoJSON text, or load a local .gpx / .kml / .geojson file…',
  uploadFile: 'Load file',
  uploadFileHint: 'Load a local .gpx, .kml, .geojson, or .json file',
  clear: 'Clear',
  samplesLabel: 'Samples:',
  sampleGpx: 'GPX hike',
  sampleKml: 'KML park',
  sampleGeojson: 'GeoJSON trail',

  statDetected: 'Source format',
  statFeatures: 'Features / pts',
  statDistance: 'Track distance',
  statElevation: 'Elevation gain',
  statNone: '—',
  statUnknown: 'Empty',
  defaultFeatureName: (index: number) => `Feature ${index}`,
  distanceZero: '0 km',
  distanceMeters: (meters: number) => `${meters} m`,
  distanceKm: (km: string) => `${km} km`,
  elevationMeters: (meters: string) => `${meters} m`,
  featuresPtsValue: (features: string, pts: string) => `${features} / ${pts}`,
  distanceDetail: (miles: string) => `${miles} mi`,
  elevationDetail: (loss: string) => `${loss} loss`,
  noElevationDetail: '2D coordinates',
  bboxSummary: (minLat: string, minLon: string, maxLat: string, maxLon: string) =>
    `Bounds: ${minLat}, ${minLon} → ${maxLat}, ${maxLon}`,
  featureCounts: (points: number, lines: number, polygons: number) =>
    `${points} ${points === 1 ? 'point' : 'points'} · ${lines} ${lines === 1 ? 'line' : 'lines'} · ${polygons} ${polygons === 1 ? 'polygon' : 'polygons'}`,

  formatGeojson: 'GeoJSON',
  formatGpx: 'GPX 1.1',
  formatKml: 'KML 2.2',
  formatCsv: 'CSV',
  formatShortGpx: 'GPX',
  formatShortKml: 'KML',

  targetFormatLabel: 'Convert to',
  precisionLabel: 'Coordinate precision',
  precisionFull: 'Keep original',
  precision4: '4 decimals (~11 m)',
  precision5: '5 decimals (~1.1 m)',
  precision6: '6 decimals (~11 cm)',
  precision7: '7 decimals (~1.1 cm)',
  prettyLabel: 'Pretty-print output',
  includeElevationLabel: 'Keep elevation (3D)',

  copyOutput: 'Copy',
  copyOutputWhat: 'Copy converted output',
  downloadOutput: 'Download',
  downloadOutputWhat: (ext: string) => `Download .${ext} file`,

  previewEmptyTitle: 'Preview appears here',
  previewEmptyText:
    'Paste or load GPX, KML, or GeoJSON data to inspect tracks, waypoints, and polygons offline.',
  previewLegendPoint: 'Waypoint',
  previewLegendLine: 'Track / Line',
  previewLegendPolygon: 'Polygon',
  previewNote: 'Offline equirectangular projection—no map tiles or network requests.',

  errorEmpty: 'Paste or load GPX, KML, or GeoJSON data to convert.',
  errorUnrecognized:
    'Could not detect GPX, KML, or GeoJSON. Make sure the input starts with valid JSON ({ ... }) or XML (<gpx ...> or <kml ...>).',
  errorInvalidJson: 'Input looks like JSON, but it could not be parsed. Check for syntax errors.',
  errorInvalidGeoJson:
    'Valid JSON, but not a recognized GeoJSON FeatureCollection, Feature, or Geometry object.',
  errorInvalidXml: 'Input looks like XML, but it is not well-formed. Check for unclosed tags.',
  errorNoFeatures: 'No geographic features or coordinates were found in this document.',
  errorFileRead: 'Could not read that file as UTF-8 text.',
  errorFileTooLarge: (maxMb: number) =>
    `That file exceeds the ${maxMb} MB limit. Try a smaller track or simplify it first.`,
  gpxPolygonNote:
    'Polygons were exported as closed GPX tracks (<trk>) because GPX 1.1 does not define filled polygon areas.',
  privacyNotice:
    'All parsing, conversion, distance math, and preview rendering run 100% locally in your browser with zero uploads.',

  sampleGpxText: `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Open Jellykit" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>Coastal Ridge Loop</name>
  </metadata>
  <wpt lat="37.8267" lon="-122.4995">
    <ele>34</ele>
    <name>Trailhead Parking</name>
    <desc>Start and finish near the bluff overlook</desc>
  </wpt>
  <wpt lat="37.8358" lon="-122.4872">
    <ele>242</ele>
    <name>Summit Overlook</name>
    <desc>Clear coastal panorama</desc>
  </wpt>
  <trk>
    <name>Coastal Ridge Trail</name>
    <trkseg>
      <trkpt lat="37.8267" lon="-122.4995"><ele>34</ele><time>2026-06-14T08:00:00Z</time></trkpt>
      <trkpt lat="37.8294" lon="-122.4958"><ele>108</ele><time>2026-06-14T08:14:00Z</time></trkpt>
      <trkpt lat="37.8329" lon="-122.4914"><ele>186</ele><time>2026-06-14T08:29:00Z</time></trkpt>
      <trkpt lat="37.8358" lon="-122.4872"><ele>242</ele><time>2026-06-14T08:45:00Z</time></trkpt>
      <trkpt lat="37.8331" lon="-122.4839"><ele>174</ele><time>2026-06-14T09:02:00Z</time></trkpt>
      <trkpt lat="37.8286" lon="-122.4896"><ele>92</ele><time>2026-06-14T09:18:00Z</time></trkpt>
      <trkpt lat="37.8267" lon="-122.4995"><ele>34</ele><time>2026-06-14T09:34:00Z</time></trkpt>
    </trkseg>
  </trk>
</gpx>`,

  sampleKmlText: `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Harbor Park Survey</name>
    <Placemark>
      <name>Meadow Reserve</name>
      <description>Protected wetland boundary</description>
      <Polygon>
        <outerBoundaryIs>
          <LinearRing>
            <coordinates>
              -122.4194,37.7749,12 -122.4130,37.7749,12 -122.4130,37.7795,15 -122.4194,37.7795,14 -122.4194,37.7749,12
            </coordinates>
          </LinearRing>
        </outerBoundaryIs>
      </Polygon>
    </Placemark>
    <Placemark>
      <name>Boardwalk Footpath</name>
      <LineString>
        <coordinates>
          -122.4188,37.7755,12 -122.4162,37.7772,14 -122.4138,37.7788,15
        </coordinates>
      </LineString>
    </Placemark>
    <Placemark>
      <name>Visitor Kiosk</name>
      <Point>
        <coordinates>-122.4188,37.7755,12</coordinates>
      </Point>
    </Placemark>
  </Document>
</kml>`,

  sampleGeojsonText: `{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "properties": {
        "name": "Riverfront Bikeway",
        "surface": "paved"
      },
      "geometry": {
        "type": "LineString",
        "coordinates": [
          [-122.6765, 45.5152, 18],
          [-122.6712, 45.5204, 21],
          [-122.6681, 45.5268, 25],
          [-122.6645, 45.5321, 19]
        ]
      }
    },
    {
      "type": "Feature",
      "properties": {
        "name": "Bridge Ramp"
      },
      "geometry": {
        "type": "Point",
        "coordinates": [-122.6712, 45.5204, 21]
      }
    }
  ]
}`,
});
