// KML and GPX to GeoJSON. Needs the browser's DOMParser.
export const runsIn = ['browser'] as const;

export const expected = {
  kml: [{ type: 'Point', coordinates: [-0.1276, 51.5072] }, 'London'],
  gpx: [
    {
      type: 'LineString',
      coordinates: [
        [2.35, 48.85, 35],
        [2.36, 48.86, 40],
      ],
    },
    'Walk',
  ],
};

export default async function check() {
  const { kml, gpx } = await import('@tmcw/togeojson');
  const parse = (xml: string) => new DOMParser().parseFromString(xml, 'text/xml');
  const fromKml = kml(
    parse(
      '<kml xmlns="http://www.opengis.net/kml/2.2"><Placemark><name>London</name><Point><coordinates>-0.1276,51.5072</coordinates></Point></Placemark></kml>',
    ),
  );
  const fromGpx = gpx(
    parse(
      '<gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1"><trk><name>Walk</name><trkseg><trkpt lat="48.85" lon="2.35"><ele>35</ele></trkpt><trkpt lat="48.86" lon="2.36"><ele>40</ele></trkpt></trkseg></trk></gpx>',
    ),
  );
  const [place] = fromKml.features;
  const [track] = fromGpx.features;
  return {
    kml: [place?.geometry, place?.properties?.name],
    gpx: [track?.geometry, track?.properties?.name],
  };
}
