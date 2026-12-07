import { describe, expect, it } from 'vitest';
import { convertGeospatial, detectSourceFormat, formatDistanceKm, haversineKm } from './logic';
import type { Options } from './options';
import { s } from './strings';

const BASE_OPTIONS: Options = {
  targetFormat: 'geojson',
  precision: '6',
  pretty: true,
  includeElevation: true,
};

describe('detectSourceFormat', () => {
  it('detects GPX, KML, and GeoJSON accurately', () => {
    expect(detectSourceFormat(s.sampleGpxText)).toBe('gpx');
    expect(detectSourceFormat(s.sampleKmlText)).toBe('kml');
    expect(detectSourceFormat(s.sampleGeojsonText)).toBe('geojson');
    expect(detectSourceFormat('plain text')).toBeNull();
    expect(detectSourceFormat('   ')).toBeNull();
  });
});

describe('convertGeospatial', () => {
  it('converts GPX with waypoints, tracks, elevations, and timestamps to GeoJSON', async () => {
    const res = await convertGeospatial(s.sampleGpxText, BASE_OPTIONS);
    expect(res.sourceFormat).toBe('gpx');
    expect(res.targetFormat).toBe('geojson');
    expect(res.extension).toBe('geojson');
    expect(res.stats.pointFeatures).toBe(2);
    expect(res.stats.lineFeatures).toBe(1);
    expect(res.stats.distanceKm).toBeGreaterThan(2.5);
    expect(res.stats.distanceKm).toBeLessThan(4.5);
    expect(res.stats.elevationGainM).toBe(208);
    expect(res.stats.elevationLossM).toBe(208);

    const parsed = JSON.parse(res.output);
    expect(parsed.type).toBe('FeatureCollection');
    expect(parsed.features).toHaveLength(3);
  });

  it('converts KML with Polygon, LineString, and Point to GeoJSON and GPX', async () => {
    const toGeo = await convertGeospatial(s.sampleKmlText, BASE_OPTIONS);
    expect(toGeo.sourceFormat).toBe('kml');
    expect(toGeo.stats.polygonFeatures).toBe(1);
    expect(toGeo.stats.lineFeatures).toBe(1);
    expect(toGeo.stats.pointFeatures).toBe(1);
    expect(toGeo.convertedPolygonsToTracks).toBe(false);

    const toGpx = await convertGeospatial(s.sampleKmlText, {
      ...BASE_OPTIONS,
      targetFormat: 'gpx',
    });
    expect(toGpx.extension).toBe('gpx');
    expect(toGpx.convertedPolygonsToTracks).toBe(true);
    expect(toGpx.output).toContain('<gpx version="1.1"');
    expect(toGpx.output).toContain('<trk>');
    expect(toGpx.output).toContain('<wpt ');
  });

  it('converts GeoJSON to KML 2.2 preserving properties as ExtendedData', async () => {
    const res = await convertGeospatial(s.sampleGeojsonText, {
      ...BASE_OPTIONS,
      targetFormat: 'kml',
    });
    expect(res.sourceFormat).toBe('geojson');
    expect(res.extension).toBe('kml');
    expect(res.output).toContain('<kml xmlns="http://www.opengis.net/kml/2.2">');
    expect(res.output).toContain('<LineString>');
    expect(res.output).toContain('<Point>');
    expect(res.output).toContain('<Data name="surface"><value>paved</value></Data>');
  });

  it('exports coordinate CSV with elevation and timestamps', async () => {
    const res = await convertGeospatial(s.sampleGpxText, {
      ...BASE_OPTIONS,
      targetFormat: 'csv',
    });
    expect(res.extension).toBe('csv');
    const lines = res.output.split('\n');
    expect(lines[0]).toBe('feature_index,name,geometry_type,latitude,longitude,elevation_m,time');
    expect(lines.length).toBe(1 + 2 + 7);
    expect(res.output).toContain('2026-06-14T08:00:00Z');
  });

  it('strips elevation when includeElevation is false and rounds coordinates', async () => {
    const res = await convertGeospatial(s.sampleGeojsonText, {
      ...BASE_OPTIONS,
      precision: '4',
      includeElevation: false,
    });
    const parsed = JSON.parse(res.output);
    const firstCoord = parsed.features[0].geometry.coordinates[0];
    expect(firstCoord).toEqual([-122.6765, 45.5152]);
    expect(res.stats.hasElevation).toBe(false);
    expect(res.stats.elevationGainM).toBeNull();
  });

  it('round-trips GeoJSON -> GPX -> GeoJSON cleanly', async () => {
    const gpx = await convertGeospatial(s.sampleGeojsonText, {
      ...BASE_OPTIONS,
      targetFormat: 'gpx',
    });
    const back = await convertGeospatial(gpx.output, {
      ...BASE_OPTIONS,
      targetFormat: 'geojson',
    });
    expect(back.stats.featureCount).toBe(2);
    expect(back.stats.lineFeatures).toBe(1);
    expect(back.stats.pointFeatures).toBe(1);
  });

  it('rejects malformed XML, invalid JSON, and unrecognized input with ToolError', async () => {
    await expect(convertGeospatial('', BASE_OPTIONS)).rejects.toThrow();
    await expect(convertGeospatial('{bad json', BASE_OPTIONS)).rejects.toThrow();
    await expect(convertGeospatial('{"hello":"world"}', BASE_OPTIONS)).rejects.toThrow();
    await expect(convertGeospatial('<gpx><unclosed></gpx>', BASE_OPTIONS)).rejects.toThrow();
    await expect(convertGeospatial('just words', BASE_OPTIONS)).rejects.toThrow();
  });

  it('computes accurate Haversine distance and formats meters/kilometers', () => {
    // 1 degree of latitude at equator is ~111.195 km
    const dist = haversineKm([0, 0], [0, 1]);
    expect(dist).toBeGreaterThan(111.1);
    expect(dist).toBeLessThan(111.3);
    expect(formatDistanceKm(0.42)).toBe('420 m');
    expect(formatDistanceKm(5.321)).toBe('5.32 km');
  });
});
