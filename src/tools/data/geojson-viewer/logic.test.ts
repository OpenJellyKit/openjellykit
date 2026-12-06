import { describe, expect, it } from 'vitest';
import {
  featureReadout,
  fitView,
  formatDegrees,
  graticule,
  gridStep,
  hitTest,
  insidePolygon,
  MAX_ISSUES,
  parseGeoJson,
  project,
  projectFeatures,
  signedArea,
  summaryReadout,
  unproject,
  type Lonlat,
} from './logic';
import { s } from './strings';

const fc = (...features: unknown[]) => JSON.stringify({ type: 'FeatureCollection', features });
const feature = (geometry: unknown, properties: unknown = {}) => ({
  type: 'Feature',
  properties,
  geometry,
});
const square: Lonlat[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
  [0, 0],
];

const messages = (text: string) => parseGeoJson(text).issues.map((i) => i.message);

describe('parseGeoJson: valid input', () => {
  it('reads the sample without a single problem', () => {
    const parsed = parseGeoJson(s.sample);
    expect(parsed.issues).toEqual([]);
    expect(parsed.features).toHaveLength(4);
    expect(parsed.types).toEqual([
      ['Polygon', 1],
      ['LineString', 1],
      ['Point', 1],
      ['MultiPoint', 1],
    ]);
    expect(parsed.vertices).toBe(5 + 5 + 1 + 2);
    expect(parsed.bbox).toEqual([-0.1352, 51.4998, -0.1187, 51.5062]);
    expect(parsed.features[2]).toMatchObject({ id: 'cafe-17', label: 'Kiosk café' });
    expect(parsed.propertyKeys).toContain('opening_hours');
  });

  it('accepts a bare Feature and a bare geometry', () => {
    const one = parseGeoJson(JSON.stringify(feature({ type: 'Point', coordinates: [10, 20] })));
    expect(one.rootType).toBe('Feature');
    expect(one.features[0]?.shapes.points).toEqual([[10, 20]]);
    const bare = parseGeoJson(
      JSON.stringify({
        type: 'LineString',
        coordinates: [
          [0, 0],
          [1, 1],
        ],
      }),
    );
    expect(bare.features[0]?.shapes.lines).toEqual([
      [
        [0, 0],
        [1, 1],
      ],
    ]);
    expect(bare.issues).toEqual([]);
  });

  it('reads every geometry type, including collections and holes', () => {
    const hole: Lonlat[] = [
      [0.2, 0.2],
      [0.2, 0.8],
      [0.8, 0.8],
      [0.8, 0.2],
      [0.2, 0.2],
    ];
    const parsed = parseGeoJson(
      fc(
        feature({
          type: 'MultiLineString',
          coordinates: [
            [
              [0, 0],
              [1, 1],
            ],
            [
              [2, 2],
              [3, 3],
            ],
          ],
        }),
        feature({ type: 'Polygon', coordinates: [square, hole] }),
        feature({ type: 'MultiPolygon', coordinates: [[square], [square]] }),
        feature({
          type: 'GeometryCollection',
          geometries: [
            { type: 'Point', coordinates: [5, 5] },
            {
              type: 'LineString',
              coordinates: [
                [0, 0],
                [5, 5],
              ],
            },
          ],
        }),
        feature(null),
      ),
    );
    expect(parsed.issues).toEqual([]);
    expect(parsed.features.map((f) => f.geometryType)).toEqual([
      'MultiLineString',
      'Polygon',
      'MultiPolygon',
      'GeometryCollection',
      null,
    ]);
    expect(parsed.features[3]?.shapes.points).toEqual([[5, 5]]);
    expect(parsed.types.at(-1)).toEqual([s.noGeometry, 1]);
  });

  it('keeps altitude without complaint and reads Unicode properties', () => {
    const parsed = parseGeoJson(
      fc(
        feature(
          { type: 'Point', coordinates: [139.7, 35.68, 40] },
          { 名前: '東京 🗼', n: 3, o: { a: [1] } },
        ),
      ),
    );
    expect(parsed.issues).toEqual([]);
    expect(parsed.features[0]?.properties).toEqual([
      ['名前', '東京 🗼'],
      ['n', '3'],
      ['o', '{"a":[1]}'],
    ]);
    expect(parsed.features[0]?.label).toBeNull();
  });

  it('is safe with hostile property names', () => {
    const text =
      '{"type":"Feature","geometry":null,"properties":{"__proto__":{"x":1},"constructor":"c"}}';
    const parsed = parseGeoJson(text);
    expect(parsed.features[0]?.properties).toEqual([
      ['__proto__', '{"x":1}'],
      ['constructor', 'c'],
    ]);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it('handles many features quickly', () => {
    const many = Array.from({ length: 20_000 }, (_, i) =>
      feature({ type: 'Point', coordinates: [(i % 360) - 180, ((i % 180) - 90) / 2] }, { i }),
    );
    const started = Date.now();
    const parsed = parseGeoJson(fc(...many));
    expect(parsed.features).toHaveLength(20_000);
    expect(Date.now() - started).toBeLessThan(3000);
  });
});

describe('parseGeoJson: problems', () => {
  it('refuses what is not GeoJSON at all', () => {
    expect(() => parseGeoJson('')).toThrow(s.emptyInput);
    expect(() => parseGeoJson('  \n ')).toThrow(s.emptyInput);
    expect(() => parseGeoJson('{"type":')).toThrow(s.notJson);
    expect(() => parseGeoJson('[1,2]')).toThrow(s.notObject);
    expect(() => parseGeoJson('{"a":1}')).toThrow(s.noType);
    expect(() => parseGeoJson('{"type":"Topology"}')).toThrow('“Topology” is not a GeoJSON type.');
    expect(() => parseGeoJson('{"type":"FeatureCollection"}')).toThrow(s.noFeaturesArray);
  });

  it('reports an open ring and a short ring, with where', () => {
    const parsed = parseGeoJson(
      fc(
        feature({
          type: 'Polygon',
          coordinates: [
            [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
            ],
          ],
        }),
        feature({
          type: 'Polygon',
          coordinates: [
            [
              [0, 0],
              [1, 0],
              [0, 0],
            ],
          ],
        }),
      ),
    );
    expect(parsed.issues).toEqual([
      { severity: 'error', path: 'features[0].geometry.coordinates[0]', message: s.openRing },
      { severity: 'error', path: 'features[1].geometry.coordinates[0]', message: s.shortRing },
    ]);
    expect(parsed.errorCount).toBe(2);
  });

  it('reports bad positions and short lines', () => {
    const parsed = parseGeoJson(
      fc(
        feature({ type: 'Point', coordinates: [1] }),
        feature({ type: 'Point', coordinates: ['1', 2] }),
        feature({ type: 'LineString', coordinates: [[0, 0]] }),
        feature({ type: 'Point' }),
      ),
    );
    expect(parsed.issues.map((i) => [i.path, i.message])).toEqual([
      ['features[0].geometry.coordinates', s.badPosition],
      ['features[1].geometry.coordinates', s.badPosition],
      ['features[2].geometry.coordinates', s.shortLine],
      ['features[3].geometry.coordinates', s.noCoordinates],
    ]);
  });

  it('warns about ranges, winding, crs and missing properties', () => {
    const clockwise = [...square].reverse();
    expect(messages(fc(feature({ type: 'Point', coordinates: [530000, 180000] })))).toEqual([
      s.outOfRange,
    ]);
    expect(messages(fc(feature({ type: 'Polygon', coordinates: [clockwise] })))).toEqual([
      s.winding,
    ]);
    expect(messages(JSON.stringify({ type: 'FeatureCollection', crs: {}, features: [] }))).toEqual([
      s.crsMember,
    ]);
    expect(
      messages(fc({ type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] } })),
    ).toEqual([s.noProperties]);
    expect(messages(fc(feature({ type: 'Point', coordinates: [0, 0, 0, 0] })))).toEqual([
      s.extraDimensions,
    ]);
  });

  it('reports structural errors in features', () => {
    const parsed = parseGeoJson(
      fc(
        { type: 'Feat' },
        { type: 'Feature', properties: {} },
        { type: 'Feature', properties: 3, geometry: null },
        { type: 'Feature', properties: {}, geometry: null, id: { a: 1 } },
        feature({ type: 'Circle', coordinates: [0, 0] }),
      ),
    );
    expect(parsed.issues.map((i) => i.message)).toEqual([
      s.notFeature,
      s.noGeometryMember,
      s.propertiesNotObject,
      s.badId,
      '“Circle” is not a GeoJSON geometry type.',
    ]);
  });

  it('stops deeply nested collections without overflowing the stack', () => {
    let geometry: unknown = { type: 'Point', coordinates: [0, 0] };
    for (let i = 0; i < 1000; i++)
      geometry = { type: 'GeometryCollection', geometries: [geometry] };
    const parsed = parseGeoJson(JSON.stringify(feature(geometry)));
    expect(parsed.issues.map((i) => i.message)).toContain(s.tooDeep);
  });

  it('survives absurdly nested coordinates', () => {
    const depth = 100_000;
    const text = `{"type":"Point","coordinates":${'['.repeat(depth)}${']'.repeat(depth)}}`;
    let outcome: string;
    try {
      outcome = parseGeoJson(text).issues[0]?.message ?? '';
    } catch (error) {
      outcome = (error as Error).message;
    }
    expect([s.badPosition, s.notJson]).toContain(outcome);
  });

  it('keeps at most MAX_ISSUES problems but counts them all', () => {
    const bad = Array.from({ length: MAX_ISSUES + 50 }, () =>
      feature({ type: 'Point', coordinates: [] }),
    );
    const parsed = parseGeoJson(fc(...bad));
    expect(parsed.issues).toHaveLength(MAX_ISSUES);
    expect(parsed.errorCount).toBe(MAX_ISSUES + 50);
    const readout = summaryReadout(parsed);
    expect(readout.summary?.tone).toBe('danger');
    expect(
      readout.sections.some(
        (x) => x.kind === 'note' && x.text === s.moreProblems(MAX_ISSUES, MAX_ISSUES + 50),
      ),
    ).toBe(true);
  });
});

describe('geometry helpers', () => {
  it('signed area: counterclockwise is positive', () => {
    expect(signedArea(square)).toBe(2);
    expect(signedArea([...square].reverse())).toBe(-2);
  });

  it('point in polygon respects holes', () => {
    const outer: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ];
    const hole: [number, number][] = [
      [3, 3],
      [7, 3],
      [7, 7],
      [3, 7],
      [3, 3],
    ];
    expect(insidePolygon(1, 1, [outer, hole])).toBe(true);
    expect(insidePolygon(5, 5, [outer, hole])).toBe(false);
    expect(insidePolygon(11, 5, [outer, hole])).toBe(false);
  });

  it('fits the box into the canvas and round-trips', () => {
    const view = fitView([0, 0, 10, 10], 400, 300, 20);
    // Latitude limits the scale here: 260 px for 10 degrees.
    expect(view.scale).toBeCloseTo(26, 10);
    const [x, y] = project(view, [10, 10]);
    expect(y).toBeCloseTo(20, 10);
    const [lon, lat] = unproject(view, x, y);
    expect(lon).toBeCloseTo(10, 10);
    expect(lat).toBeCloseTo(10, 10);
  });

  it('stretches longitude by the cosine of the middle latitude', () => {
    const view = fitView([0, 59, 2, 61], 1000, 1000, 0);
    expect(view.k).toBeCloseTo(0.5, 10);
  });

  it('gives a single point some extent', () => {
    const view = fitView([5, 5, 5, 5], 200, 200);
    expect(Number.isFinite(view.scale)).toBe(true);
    expect(project(view, [5, 5])).toEqual([100, 100]);
  });

  it('finds the feature under the pointer: points, then lines, then areas', () => {
    const parsed = parseGeoJson(s.sample);
    const view = fitView(parsed.bbox!, 600, 400);
    const scene = projectFeatures(view, parsed.features);
    const [cx, cy] = project(view, [-0.1268, 51.504]);
    expect(hitTest(scene, cx, cy, 4)).toBe(2);
    const [lx, ly] = project(view, [-0.1352, 51.4998]);
    expect(hitTest(scene, lx + 1, ly, 4)).toBe(1);
    const [px, py] = project(view, [-0.128, 51.503]);
    expect(hitTest(scene, px, py, 4)).toBe(0);
    expect(hitTest(scene, 2, 2, 4)).toBeNull();
  });

  it('grid steps are round numbers', () => {
    expect(gridStep(100)).toBe(20);
    expect(gridStep(7)).toBe(2);
    expect(gridStep(0.016)).toBeCloseTo(0.005, 12);
  });

  it('graticule labels say which hemisphere', () => {
    expect(formatDegrees(-0.125, 3, 'lon')).toBe('0.125° W');
    expect(formatDegrees(51.5, 1, 'lat')).toBe('51.5° N');
    expect(formatDegrees(0, 0, 'lat')).toBe('0°');
    const grid = graticule(fitView([-10, -10, 10, 10], 400, 400));
    expect(grid.meridians.map((m) => m.label)).toContain('0°');
    expect(grid.parallels.length).toBeGreaterThan(2);
  });

  it('a graticule ends even where a grid step is below floating-point resolution', () => {
    // Far out of range: a step of 1e-9 cannot move a value of 1e20 at all.
    const view = fitView([1e20, 1e20, 1e20, 1e20], 400, 300);
    const grid = graticule(view);
    expect(grid.meridians.length).toBeLessThan(100);
    expect(grid.parallels.length).toBeLessThan(100);
  });
});

describe('large and hostile files', () => {
  it('reads a MultiPoint of several hundred thousand positions', () => {
    const coordinates = Array.from({ length: 300_000 }, (_, i) => [
      (i % 360) - 180,
      ((i % 180) - 90) / 2,
    ]);
    const parsed = parseGeoJson(JSON.stringify({ type: 'MultiPoint', coordinates }));
    expect(parsed.vertices).toBe(300_000);
    expect(parsed.features[0]?.shapes.points).toHaveLength(300_000);
  });
});

describe('readouts', () => {
  it('summarises a valid file', () => {
    const readout = summaryReadout(parseGeoJson(s.sample));
    expect(readout.summary).toEqual({ tone: 'ok', text: 'Valid GeoJSON with 4 features.' });
  });

  it('shows a feature with its properties', () => {
    const parsed = parseGeoJson(s.sample);
    const readout = featureReadout(parsed.features[2]!);
    const props = readout.sections[1];
    expect(props?.kind === 'rows' && props.rows.map((r) => [r.label, r.value])).toEqual([
      ['name', 'Kiosk café'],
      ['opening_hours', 'Mo-Su 08:00-18:00'],
    ]);
  });
});
