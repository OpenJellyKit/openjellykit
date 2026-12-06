import { describe, expect, it } from 'vitest';
import type { PhotoMetadata, Tag } from '@/engines/image-metadata';
import type { Readout } from '@/lib/readout';
import {
  buildReadout,
  cameraName,
  formatAperture,
  formatEv,
  formatExifDate,
  formatGpsTime,
  formatLensRange,
  formatResolution,
  formatShutter,
  inspectPhoto,
  MAX_TABLE_ROWS,
  orientationLabel,
  toDms,
  trimNumber,
} from './logic';
import { s } from './strings';

const EMPTY: PhotoMetadata = {
  container: 'jpeg',
  gps: null,
  device: { make: null, model: null, lens: null, software: null, serial: null },
  times: { taken: null, digitized: null, modified: null },
  owner: { artist: null, copyright: null, owner: null },
  orientation: null,
  hasThumbnail: false,
  blocks: [],
  tags: [],
};

const tag = (group: Tag['group'], name: string, value: string | null): Tag => ({
  group,
  name,
  value,
});

function rows(readout: Readout, title: string): Record<string, string> {
  const section = readout.sections.find((x) => x.kind === 'rows' && x.title === title);
  if (section?.kind !== 'rows') return {};
  return Object.fromEntries(section.rows.map((r) => [r.label, r.value]));
}

function stats(readout: Readout): Record<string, string> {
  const section = readout.sections.find((x) => x.kind === 'stats');
  if (section?.kind !== 'stats') return {};
  return Object.fromEntries(section.stats.map((r) => [r.label, r.value]));
}

describe('formatShutter', () => {
  it('writes short exposures as fractions of a second', () => {
    expect(formatShutter(0.004)).toBe('1/250 s');
    expect(formatShutter(1 / 8000)).toBe('1/8000 s');
    expect(formatShutter(0.5)).toBe('1/2 s');
    expect(formatShutter(1 / 3)).toBe('1/3 s');
  });
  it('writes long exposures and odd values as decimals', () => {
    expect(formatShutter(1)).toBe('1 s');
    expect(formatShutter(2.5)).toBe('2.5 s');
    expect(formatShutter(30)).toBe('30 s');
    expect(formatShutter(0.3)).toBe('0.3 s');
  });
  it('refuses zero, negatives and nonsense', () => {
    expect(formatShutter(0)).toBeNull();
    expect(formatShutter(-1)).toBeNull();
    expect(formatShutter(Number.NaN)).toBeNull();
    expect(formatShutter(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('formatAperture', () => {
  it('writes f-numbers', () => {
    expect(formatAperture(2.8)).toBe('f/2.8');
    expect(formatAperture(4)).toBe('f/4');
    expect(formatAperture(1.4)).toBe('f/1.4');
    expect(formatAperture(5.656854)).toBe('f/5.7');
    expect(formatAperture(0)).toBeNull();
  });
});

describe('formatEv', () => {
  it('uses the thirds and halves cameras step in', () => {
    expect(formatEv(0)).toBe('0 EV');
    expect(formatEv(1 / 3)).toBe('+1/3 EV');
    expect(formatEv(-2 / 3)).toBe('−2/3 EV');
    expect(formatEv(0.5)).toBe('+1/2 EV');
    expect(formatEv(1)).toBe('+1 EV');
    expect(formatEv(-5 / 3)).toBe('−1 2/3 EV');
    expect(formatEv(2.3333333)).toBe('+2 1/3 EV');
    expect(formatEv(-0.99)).toBe('−1 EV');
  });
  it('falls back to decimals for other steps', () => {
    expect(formatEv(0.7)).toBe('+0.7 EV');
    expect(formatEv(-1.15)).toBe('−1.15 EV');
    expect(formatEv(Number.NaN)).toBeNull();
  });
});

describe('formatLensRange', () => {
  it('describes zooms, variable apertures and primes', () => {
    expect(formatLensRange([24, 105, 4, 4])).toBe('24–105 mm f/4');
    expect(formatLensRange([18, 55, 3.5, 5.6])).toBe('18–55 mm f/3.5–5.6');
    expect(formatLensRange([50, 50, 1.8, 1.8])).toBe('50 mm f/1.8');
    expect(formatLensRange([4.25, 4.25, 1.8, 1.8])).toBe('4.3 mm f/1.8');
  });
  it('leaves out an unknown aperture and refuses an unknown range', () => {
    expect(formatLensRange([70, 200, 0, 0])).toBe('70–200 mm');
    expect(formatLensRange([70, 200])).toBe('70–200 mm');
    expect(formatLensRange([0, 0, 0, 0])).toBeNull();
    expect(formatLensRange([])).toBeNull();
  });
});

describe('formatExifDate', () => {
  it('rewrites EXIF dates with fractions and offsets', () => {
    expect(formatExifDate('2024:05:01 14:22:10')).toBe('2024-05-01 14:22:10');
    expect(formatExifDate('2024:05:01 14:22:10', '45', '+02:00')).toBe(
      '2024-05-01 14:22:10.45 +02:00',
    );
    expect(formatExifDate('2024:05:01 14:22:10', ' ', 'junk')).toBe('2024-05-01 14:22:10');
  });
  it('treats an unset clock as absent and keeps other shapes as stored', () => {
    expect(formatExifDate('    :  :     :  :  ')).toBeNull();
    expect(formatExifDate('0000:00:00 00:00:00')).toBeNull();
    expect(formatExifDate('')).toBeNull();
    expect(formatExifDate(null)).toBeNull();
    expect(formatExifDate('2024-05-01T14:22:10+02:00')).toBe('2024-05-01T14:22:10+02:00');
  });
});

describe('formatGpsTime', () => {
  it('joins the GPS date and time in UTC', () => {
    expect(formatGpsTime('2024:05:01', '12, 22, 5')).toBe('2024-05-01 12:22:05 UTC');
    expect(formatGpsTime(null, '7, 3, 9.5')).toBe('07:03:09.5 UTC');
  });
  it('refuses missing or impossible times', () => {
    expect(formatGpsTime('2024:05:01', null)).toBeNull();
    expect(formatGpsTime('2024:05:01', '12, 22')).toBeNull();
    expect(formatGpsTime('2024:05:01', '25, 0, 0')).toBeNull();
    expect(formatGpsTime('2024:05:01', 'a, b, c')).toBeNull();
  });
});

describe('toDms', () => {
  it('converts known places', () => {
    // The Eiffel Tower: 48° 51′ 29.4″ N, 2° 17′ 40.2″ E.
    expect(toDms(48.858166666, 'lat')).toBe('48° 51′ 29.40″ N');
    expect(toDms(2.2945, 'lon')).toBe('2° 17′ 40.20″ E');
    // Sydney Opera House, southern and eastern; Rio, western.
    expect(toDms(-33.8568, 'lat')).toBe('33° 51′ 24.48″ S');
    expect(toDms(-43.2, 'lon')).toBe('43° 12′ 0.00″ W');
  });
  it('carries rounding into minutes and degrees', () => {
    expect(toDms(10.999999999, 'lat')).toBe('11° 0′ 0.00″ N');
    expect(toDms(0, 'lon')).toBe('0° 0′ 0.00″ E');
    expect(toDms(180, 'lon')).toBe('180° 0′ 0.00″ E');
  });
});

describe('small formatters', () => {
  it('trims numbers', () => {
    expect(trimNumber(2.8, 1)).toBe('2.8');
    expect(trimNumber(50, 1)).toBe('50');
    expect(trimNumber(0.30000000000000004, 4)).toBe('0.3');
    expect(trimNumber(100, 0)).toBe('100');
  });
  it('names cameras without repeating the make', () => {
    expect(cameraName('Canon', 'Canon EOS R5')).toBe('Canon EOS R5');
    expect(cameraName('NIKON CORPORATION', 'NIKON Z 6')).toBe('NIKON CORPORATION NIKON Z 6');
    expect(cameraName('Apple', 'iPhone 15 Pro')).toBe('Apple iPhone 15 Pro');
    expect(cameraName(null, 'X100V')).toBe('X100V');
    expect(cameraName('Leica', null)).toBe('Leica');
    expect(cameraName(null, null)).toBeNull();
  });
  it('labels orientations', () => {
    expect(orientationLabel(1)).toBe(s.orientation1);
    expect(orientationLabel(6)).toBe(s.orientation6);
    expect(orientationLabel(9)).toBeNull();
    expect(orientationLabel(0)).toBeNull();
    expect(orientationLabel(null)).toBeNull();
  });
  it('writes resolutions with their unit', () => {
    expect(formatResolution('300', '300', 'inches')).toBe('300 pixels per inch');
    expect(formatResolution('72', '72', null)).toBe('72 pixels per inch');
    expect(formatResolution('118.11', '118.11', 'Centimeter')).toBe('118.11 pixels per centimetre');
    expect(formatResolution('300', '150', '2')).toBe('300 × 150 pixels per inch');
    expect(formatResolution('0', '0', '2')).toBeNull();
    expect(formatResolution('300', '300', 'None')).toBe('300 (no unit stored)');
    expect(formatResolution('1', '2', '1')).toBe('1 × 2 (no unit stored)');
    expect(formatResolution(null, null, null)).toBeNull();
  });
});

describe('buildReadout', () => {
  const full: PhotoMetadata = {
    ...EMPTY,
    gps: { latitude: 48.858166666, longitude: 2.2945, altitude: 35.5 },
    device: {
      make: 'Canon',
      model: 'Canon EOS R5',
      lens: 'RF24-105mm F4 L IS USM',
      software: 'Firmware 1.8.1',
      serial: '012345',
    },
    times: { taken: '2024:05:01 14:22:10', digitized: null, modified: null },
    owner: { artist: 'Ana Ruiz', copyright: '© Ana Ruiz', owner: null },
    orientation: 6,
    hasThumbnail: true,
    tags: [
      tag('ifd0', 'Make', 'Canon'),
      tag('ifd0', 'Model', 'Canon EOS R5'),
      tag('ifd0', 'XResolution', '300'),
      tag('ifd0', 'YResolution', '300'),
      tag('ifd0', 'ResolutionUnit', 'inches'),
      tag('exif', 'ExposureTime', '0.004'),
      tag('exif', 'FNumber', '2.8'),
      tag('exif', 'ISO', '400'),
      tag('exif', 'ExposureCompensation', '-0.3333333333333333'),
      tag('exif', 'ExposureProgram', 'Aperture priority'),
      tag('exif', 'Flash', 'Flash did not fire'),
      tag('exif', 'FocalLength', '50'),
      tag('exif', 'FocalLengthIn35mmFormat', '50'),
      tag('exif', 'LensInfo', '24, 105, 4, 4'),
      tag('exif', 'DateTimeOriginal', '2024:05:01 14:22:10'),
      tag('exif', 'SubSecTimeOriginal', '45'),
      tag('exif', 'OffsetTimeOriginal', '+02:00'),
      tag('exif', 'ExifImageWidth', '8192'),
      tag('exif', 'ExifImageHeight', '5464'),
      tag('exif', 'ColorSpace', 'sRGB'),
      tag('exif', 'BodySerialNumber', '012345'),
      tag('gps', 'GPSDateStamp', '2024:05:01'),
      tag('gps', 'GPSTimeStamp', '12, 22, 5'),
      tag('gps', 'GPSImgDirection', '180.5'),
      tag('iptc', 'Keywords', 'paris, tower'),
      tag('iptc', 'City', 'Paris'),
      tag('iptc', 'Country', 'France'),
      tag('exif', 'MakerNote', null),
    ],
  };

  it('leads with an overview a photographer reads at a glance', () => {
    const readout = buildReadout(full);
    expect(readout.summary).toEqual({ tone: 'ok', text: s.summaryFound(full.tags.length) });
    expect(stats(readout)).toEqual({
      [s.statCamera]: 'Canon EOS R5',
      [s.statLens]: 'RF24-105mm F4 L IS USM',
      [s.statExposure]: '1/250 s · f/2.8 · ISO 400',
      [s.statTaken]: '2024-05-01 14:22:10.45 +02:00',
    });
  });

  it('groups camera, lens, exposure, time, place and picture details', () => {
    const readout = buildReadout(full);
    expect(rows(readout, s.camera)).toMatchObject({
      [s.make]: 'Canon',
      [s.model]: 'Canon EOS R5',
      [s.software]: 'Firmware 1.8.1',
      [s.serial]: '012345',
    });
    expect(rows(readout, s.lens)).toEqual({
      [s.lensModel]: 'RF24-105mm F4 L IS USM',
      [s.lensRange]: '24–105 mm f/4',
      [s.focalLength]: '50 mm',
    });
    expect(rows(readout, s.exposure)).toEqual({
      [s.shutter]: '1/250 s',
      [s.aperture]: 'f/2.8',
      [s.iso]: '400',
      [s.compensation]: '−1/3 EV',
      [s.program]: 'Aperture priority',
      [s.flash]: 'Flash did not fire',
    });
    expect(rows(readout, s.times)).toEqual({
      [s.taken]: '2024-05-01 14:22:10.45 +02:00',
      [s.gpsTime]: '2024-05-01 12:22:05 UTC',
    });
    expect(rows(readout, s.location)).toEqual({
      [s.coordinates]: '48.858167, 2.294500',
      [s.latitude]: '48° 51′ 29.40″ N',
      [s.longitude]: '2° 17′ 40.20″ E',
      [s.altitude]: '35.5 m above sea level',
      [s.direction]: '180.5°',
    });
    expect(rows(readout, s.picture)).toEqual({
      [s.format]: 'JPEG',
      [s.storedSize]: '8,192 × 5,464 px',
      [s.orientation]: s.orientation6,
      [s.colorSpace]: 'sRGB',
      [s.resolution]: '300 pixels per inch',
      [s.thumbnail]: s.yes,
    });
    expect(rows(readout, s.description)).toEqual({
      [s.keywords]: 'paris, tower',
      [s.artist]: 'Ana Ruiz',
      [s.copyright]: '© Ana Ruiz',
      [s.place]: 'Paris, France',
    });
    expect(readout.sections).toContainEqual({ kind: 'note', tone: 'info', text: s.locationNote });
  });

  it('lists every field, with binary values marked', () => {
    const table = buildReadout(full).sections.find((x) => x.kind === 'table');
    expect(table?.kind === 'table' && table.rows.length).toBe(full.tags.length);
    expect(table?.kind === 'table' && table.rows.at(-1)).toEqual(['EXIF', 'MakerNote', s.binary]);
    expect(table?.kind === 'table' && table.rows.find((r) => r[1] === 'City')?.[0]).toBe('IPTC');
  });

  it('reports a file with nothing in it plainly', () => {
    const readout = buildReadout(EMPTY);
    expect(readout.summary).toEqual({ tone: 'info', text: s.summaryNone });
    expect(readout.sections).toEqual([
      { kind: 'rows', title: s.picture, rows: [{ label: s.format, value: 'JPEG' }] },
    ]);
  });

  it('shows the 35 mm equivalent, APEX fallbacks and a place below sea level', () => {
    const readout = buildReadout({
      ...EMPTY,
      container: 'heic',
      gps: { latitude: 31.5, longitude: 35.5, altitude: -430 },
      tags: [
        tag('exif', 'FocalLength', '6.86'),
        tag('exif', 'FocalLengthIn35mmFormat', '24'),
        tag('exif', 'ShutterSpeedValue', '8'),
        tag('exif', 'ApertureValue', '5'),
      ],
    });
    expect(rows(readout, s.lens)[s.focalLength]).toBe('6.9 mm (24 mm full-frame equivalent)');
    expect(rows(readout, s.exposure)).toEqual({ [s.shutter]: '1/256 s', [s.aperture]: 'f/5.7' });
    expect(rows(readout, s.location)[s.altitude]).toBe('430 m below sea level');
    expect(rows(readout, s.picture)[s.format]).toBe('HEIC');
  });

  it('falls back to XMP and PNG dates the engine found', () => {
    const readout = buildReadout({
      ...EMPTY,
      container: 'png',
      times: {
        taken: '2023-11-02T09:15:00+01:00',
        digitized: null,
        modified: '2023-11-03 08:00:00',
      },
      tags: [tag('png', 'tIME', '2023-11-03 08:00:00')],
    });
    expect(rows(readout, s.times)).toEqual({
      [s.taken]: '2023-11-02T09:15:00+01:00',
      [s.modified]: '2023-11-03 08:00:00',
    });
  });

  it('is not fooled by hostile field names, junk numbers or Unicode', () => {
    const readout = buildReadout({
      ...EMPTY,
      device: { ...EMPTY.device, make: 'ソニー', model: 'α7 IV 📷' },
      tags: [
        tag('xmp', '__proto__', 'x'),
        tag('xmp', 'constructor', 'y'),
        tag('exif', 'ExposureTime', 'NaN'),
        tag('exif', 'FNumber', ''),
        tag('exif', 'ISO', '-5'),
        tag('gps', 'GPSImgDirection', '999'),
      ],
    });
    expect(stats(readout)).toEqual({ [s.statCamera]: 'ソニー α7 IV 📷' });
    expect(rows(readout, s.exposure)).toEqual({});
    const table = readout.sections.find((x) => x.kind === 'table');
    expect(table?.kind === 'table' && table.rows.map((r) => r[1])).toContain('__proto__');
  });

  it('caps the field table and says so', () => {
    const many = Array.from({ length: MAX_TABLE_ROWS + 25 }, (_, i) =>
      tag('xmp', `Field${i}`, String(i)),
    );
    const readout = buildReadout({ ...EMPTY, tags: many });
    const table = readout.sections.find((x) => x.kind === 'table');
    expect(table?.kind === 'table' && table.rows.length).toBe(MAX_TABLE_ROWS);
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.moreFields(MAX_TABLE_ROWS, MAX_TABLE_ROWS + 25),
    });
  });
});

/** A little-endian TIFF with IFD0, an EXIF directory and a GPS directory. */
type Entry = [tag: number, type: 2 | 3 | 4 | 5, value: string | number[] | [number, number][]];
function buildTiff(ifd0: Entry[], exif: Entry[], gps: Entry[]): Uint8Array {
  const size = (e: Entry) =>
    e[1] === 2 ? (e[2] as string).length + 1 : e[2].length * (e[1] === 3 ? 2 : e[1] === 4 ? 4 : 8);
  const dirSize = (entries: Entry[]) =>
    2 + entries.length * 12 + 4 + entries.reduce((n, e) => n + (size(e) > 4 ? size(e) : 0), 0);
  const head0: Entry[] = [...ifd0, [0x8769, 4, [0]], [0x8825, 4, [0]]];
  const at0 = 8;
  const atExif = at0 + dirSize(head0);
  const atGps = atExif + dirSize(exif);
  head0[head0.length - 2] = [0x8769, 4, [atExif]];
  head0[head0.length - 1] = [0x8825, 4, [atGps]];
  const out = new Uint8Array(atGps + dirSize(gps));
  const view = new DataView(out.buffer);
  out.set([0x49, 0x49, 42, 0]);
  view.setUint32(4, at0, true);
  const write = (at: number, entries: Entry[]) => {
    const sorted = [...entries].sort((a, b) => a[0] - b[0]);
    view.setUint16(at, sorted.length, true);
    let data = at + 2 + sorted.length * 12 + 4;
    sorted.forEach(([id, type, value], i) => {
      const p = at + 2 + i * 12;
      const bytes = new Uint8Array(size([id, type, value]));
      const v = new DataView(bytes.buffer);
      if (type === 2) bytes.set(Array.from(value as string, (c) => c.charCodeAt(0)));
      else if (type === 3) (value as number[]).forEach((n, k) => v.setUint16(k * 2, n, true));
      else if (type === 4) (value as number[]).forEach((n, k) => v.setUint32(k * 4, n, true));
      else
        (value as [number, number][]).forEach(([a, b], k) => {
          v.setUint32(k * 8, a, true);
          v.setUint32(k * 8 + 4, b, true);
        });
      view.setUint16(p, id, true);
      view.setUint16(p + 2, type, true);
      view.setUint32(p + 4, type === 2 ? bytes.length : (value as unknown[]).length, true);
      if (bytes.length <= 4) out.set(bytes, p + 8);
      else {
        view.setUint32(p + 8, data, true);
        out.set(bytes, data);
        data += bytes.length;
      }
    });
  };
  write(at0, head0);
  write(atExif, exif);
  write(atGps, gps);
  return out;
}

describe('inspectPhoto', () => {
  it('reads a real TIFF structure end to end', async () => {
    const file = buildTiff(
      [
        [0x010f, 2, 'FUJIFILM'],
        [0x0110, 2, 'X100V'],
        [0x0112, 3, [1]],
      ],
      [
        [0x829a, 5, [[1, 1000]]],
        [0x829d, 5, [[20, 10]]],
        [0x8827, 3, [160]],
        [0x9003, 2, '2025:08:14 19:03:41'],
        [0x9204, 5, [[2, 3]]],
        [0x920a, 5, [[23, 1]]],
        [0xa405, 3, [35]],
      ],
      [
        [1, 2, 'S'],
        [
          2,
          5,
          [
            [33, 1],
            [51, 1],
            [2448, 100],
          ],
        ],
        [3, 2, 'E'],
        [
          4,
          5,
          [
            [151, 1],
            [12, 1],
            [3600, 100],
          ],
        ],
      ],
    );
    const readout = await inspectPhoto(file);
    expect(stats(readout)).toEqual({
      [s.statCamera]: 'FUJIFILM X100V',
      [s.statExposure]: '1/1000 s · f/2 · ISO 160',
      [s.statTaken]: '2025-08-14 19:03:41',
    });
    expect(rows(readout, s.lens)[s.focalLength]).toBe('23 mm (35 mm full-frame equivalent)');
    expect(rows(readout, s.exposure)[s.compensation]).toBe('+2/3 EV');
    expect(rows(readout, s.location)).toMatchObject({
      [s.latitude]: '33° 51′ 24.48″ S',
      [s.longitude]: '151° 12′ 36.00″ E',
    });
    expect(rows(readout, s.picture)[s.format]).toBe('TIFF');
  });

  it('names the colour space a camera stores as a number', async () => {
    const withSpace = (value: number) => buildTiff([], [[0xa001, 3, [value]]], []);
    expect(rows(await inspectPhoto(withSpace(1)), s.picture)[s.colorSpace]).toBe('sRGB');
    expect(rows(await inspectPhoto(withSpace(65535)), s.picture)[s.colorSpace]).toBe(
      s.uncalibrated,
    );
    expect(rows(await inspectPhoto(withSpace(2)), s.picture)[s.colorSpace]).toBe('2');
  });

  it('says an XMP block is present instead of claiming the file is empty', async () => {
    const text = new TextEncoder();
    const segment = (marker: number, data: Uint8Array) =>
      Uint8Array.of(0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 0xff, ...data);
    const jpeg = (...segments: Uint8Array[]) =>
      Uint8Array.of(
        0xff,
        0xd8,
        ...segments.flatMap((x) => [...x]),
        ...segment(0xc0, Uint8Array.of(8, 0, 1, 0, 1, 1, 1, 0x11, 0)),
        ...segment(0xda, Uint8Array.of(1, 1, 0, 0, 0x3f, 0)),
        0x12,
        0x34,
        0xff,
        0xd9,
      );
    const xmp = segment(
      0xe1,
      text.encode(
        'http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"><photoshop:City>Cork</photoshop:City></rdf:Description></rdf:RDF></x:xmpmeta>',
      ),
    );
    const exif = segment(
      0xe1,
      Uint8Array.of(...text.encode('Exif\0\0'), ...buildTiff([[0x010f, 2, 'Ricoh']], [], [])),
    );

    const only = await inspectPhoto(jpeg(xmp));
    expect(only.summary).toEqual({ tone: 'info', text: s.summaryXmpOnly });

    const both = await inspectPhoto(jpeg(exif, xmp));
    expect(rows(both, s.camera)[s.make]).toBe('Ricoh');
    expect(both.sections).toContainEqual({ kind: 'note', tone: 'info', text: s.xmpNotListed });

    const plain = await inspectPhoto(jpeg(exif));
    expect(plain.sections.some((x) => x.kind === 'note' && x.text === s.xmpNotListed)).toBe(false);
  });

  it('rejects a file that is not a supported image', async () => {
    await expect(inspectPhoto(new TextEncoder().encode('hello'))).rejects.toThrow(
      'This file is not a JPEG, PNG, WebP, HEIC or TIFF image',
    );
    await expect(inspectPhoto(new Uint8Array(0))).rejects.toThrow('not a JPEG');
  });
});
