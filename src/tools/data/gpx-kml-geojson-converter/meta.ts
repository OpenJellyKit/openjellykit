import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'gpx-kml-geojson-converter',
  category: 'data',
  title: 'GPX / KML / GeoJSON Converter',
  description:
    'Convert GPS tracks, routes, waypoints, and polygons between GPX, KML, GeoJSON, and CSV with an offline coordinate preview and distance/elevation stats.',
  intro:
    'Drop a `.gpx`, `.kml`, or `.geojson` file—or paste geographic data directly—to convert cleanly between GPX 1.1, KML 2.2, RFC 7946 GeoJSON, and coordinate CSV. Input format is detected automatically, elevations and timestamps are preserved when supported, and coordinate precision can be trimmed to keep output files compact.\n\nEvery feature is previewed on a private longitude-and-latitude vector canvas with total Haversine track distance, elevation gain, and bounding box calculations—no external map tiles are ever requested, so personal routes and private survey coordinates never leave your browser.',
  keywords: [
    'gpx to geojson',
    'kml to geojson',
    'geojson to gpx',
    'geojson to kml',
    'gpx to kml',
    'kml to gpx',
    'gpx converter',
    'kml converter',
    'geojson converter',
    'gps track converter',
    'gpx to csv',
    'gis format converter',
  ],
  related: [
    'data/geojson-viewer',
    'data/xml-to-json',
    'data/json-to-xml',
    'data/csv-json-converter',
    'code/json-formatter',
    'data/xml-validator',
  ],
  howItWorks: [
    'The tool auto-detects GeoJSON, GPX 1.0/1.1, or KML 2.2 from the pasted text or uploaded file and normalizes waypoints, tracks, routes, lines, and polygons into an internal RFC 7946 FeatureCollection model.',
    'Coordinates keep optional 3D elevation (altitude in metres) and per-point timestamps where present, and can be rounded to 4–7 decimal places (~11 m down to ~11 mm precision).',
    'Track distances are computed with the spherical Haversine formula across every LineString and MultiLineString segment; elevation gain sums positive altitude steps along 3D paths.',
    'The vector preview projects coordinates with a cosine-corrected equirectangular projection inside an offline SVG—zero map tiles or network calls are made.',
  ],
  faq: [
    {
      q: 'Which GPX, KML, and GeoJSON features are preserved?',
      a: 'GPX waypoints (<wpt>), tracks (<trk>/<trkseg>/<trkpt>), and routes (<rte>/<rtept>) map to GeoJSON Points, LineStrings, and MultiLineStrings along with name, description, elevation, and timestamps. KML Placemarks inside Folders or Documents—including Point, LineString, Polygon with holes, and MultiGeometry—convert cleanly in both directions.',
    },
    {
      q: 'What happens to polygons when converting GeoJSON or KML to GPX?',
      a: 'GPX 1.1 is designed for waypoints, routes, and tracks rather than filled areas. When exporting to GPX, each polygon’s exterior ring is written as a closed track (<trk>) so GPS devices and outdoor apps can still display the boundary.',
    },
    {
      q: 'How many decimal places should I choose for coordinates?',
      a: 'Six decimal places gives roughly 11 cm resolution at the equator—accurate enough for GPS tracks and mapping while keeping file size compact. Five decimals (~1.1 m) works well for web maps; seven (~1.1 cm) suits high-precision survey data.',
    },
    {
      q: 'Does the preview load street maps or send my GPS coordinates anywhere?',
      a: 'No. Conversion and vector preview run completely offline in your browser with zero tile requests, so home addresses, running routes, and survey boundaries stay strictly on your device.',
    },
  ],
  accepts: {
    kinds: ['application/geo+json', 'application/xml'],
    maxFiles: 1,
    action: 'Convert GPX / KML / GeoJSON',
    intent: 'convert',
    relevance: 70,
  },
  limits: {
    maxTextBytes: 10 * 1024 * 1024,
    maxInputBytes: 10 * 1024 * 1024,
    warnBytes: 4 * 1024 * 1024,
  },
});
