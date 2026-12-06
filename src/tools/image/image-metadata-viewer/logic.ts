/* eslint-disable toolbox/no-hardcoded-strings -- the quoted names are EXIF, GPS, XMP and IPTC field names to look up, not text anyone reads; every word shown comes from strings.ts. */
import {
  readMetadata,
  type PhotoMetadata,
  type Tag,
  type TagGroup,
} from '@/engines/image-metadata';
import type { Readout, ReadoutRow, ReadoutSection, ReadoutStat } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

/** The full field table stops here: past it the page gets long and nobody reads on. */
export const MAX_TABLE_ROWS = 500;

export async function inspectPhoto(bytes: Uint8Array): Promise<Readout> {
  return buildReadout(await readMetadata(bytes));
}

/** Shortest decimal form with at most `digits` places: 2.80 → "2.8", 50.0 → "50". */
export function trimNumber(value: number, digits: number): string {
  const fixed = value.toFixed(digits);
  return digits > 0 ? fixed.replace(/\.?0+$/, '') : fixed;
}

function numberOf(value: string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const first = value.split(',')[0]?.trim() ?? '';
  if (first === '') return null;
  const n = Number(first);
  return Number.isFinite(n) ? n : null;
}

function numbersOf(value: string | null | undefined): number[] | null {
  if (!value) return null;
  const parts = value.split(',').map((p) => Number(p.trim()));
  return parts.length > 0 && parts.every((n) => Number.isFinite(n)) ? parts : null;
}

/** Exposure time in seconds as photographers write it: 1/250 s, 0.3 s, 2 s. */
export function formatShutter(seconds: number): string | null {
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  if (seconds >= 1) return s.seconds(trimNumber(seconds, 1));
  const denominator = 1 / seconds;
  const rounded = Math.round(denominator);
  if (rounded >= 2 && Math.abs(denominator - rounded) / denominator < 0.03) {
    return s.fractionSeconds(rounded);
  }
  return s.seconds(trimNumber(seconds, 4));
}

export function formatAperture(fNumber: number): string | null {
  if (!Number.isFinite(fNumber) || fNumber <= 0) return null;
  return s.fNumber(trimNumber(fNumber, 1));
}

const MINUS = '−';
const EV_FRACTIONS: [number, string][] = [
  [1 / 3, code`1/3`],
  [1 / 2, code`1/2`],
  [2 / 3, code`2/3`],
];

/** Exposure compensation in the thirds and halves cameras step in: +1/3 EV, −1 2/3 EV. */
export function formatEv(value: number): string | null {
  if (!Number.isFinite(value)) return null;
  const size = Math.abs(value);
  if (size < 0.005) return s.ev('0');
  const sign = value > 0 ? '+' : MINUS;
  const whole = Math.floor(size + 0.02);
  const rest = size - whole;
  let text = Math.abs(rest) < 0.02 ? String(whole) : null;
  for (const [fraction, label] of EV_FRACTIONS) {
    if (Math.abs(rest - fraction) < 0.02) text = whole > 0 ? code`${whole} ${label}` : label;
  }
  return s.ev(sign + (text ?? trimNumber(size, 2)));
}

/** Lens range from the four LensInfo numbers: shortest and longest focal length, then apertures. */
export function formatLensRange(values: number[]): string | null {
  const [wide, tele, fastWide, fastTele] = values;
  if (wide === undefined || tele === undefined || !(wide > 0) || !(tele > 0)) return null;
  const range =
    wide === tele
      ? s.lensRangePrime(trimNumber(wide, 1))
      : s.lensRangeZoom(trimNumber(wide, 1), trimNumber(tele, 1));
  if (fastWide === undefined || !(fastWide > 0)) return range;
  const aperture =
    fastTele !== undefined && fastTele > 0 && fastTele !== fastWide
      ? s.fNumber(code`${trimNumber(fastWide, 1)}–${trimNumber(fastTele, 1)}`)
      : s.fNumber(trimNumber(fastWide, 1));
  return s.lensRangeAperture(range, aperture);
}

const EXIF_DATE = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/;

/**
 * An EXIF date ("2024:05:01 14:22:10") as an ISO-like date, with fractions of a second and the
 * time-zone offset when the camera stored them. Dates in other shapes (XMP) are shown as stored.
 * A camera with no clock set fills the field with spaces or zeros; that is treated as absent.
 */
export function formatExifDate(
  raw: string | null,
  subSeconds?: string | null,
  offset?: string | null,
): string | null {
  const value = raw?.trim();
  if (!value || /^[\s:0]*$/.test(value)) return null;
  const match = EXIF_DATE.exec(value);
  if (!match) return value;
  const [, y, mo, d, h, mi, sec] = match;
  const fraction = subSeconds && /^\d+$/.test(subSeconds.trim()) ? `.${subSeconds.trim()}` : '';
  const zone = offset && /^[+-]\d{2}:\d{2}$/.test(offset.trim()) ? ` ${offset.trim()}` : '';
  return code`${y}-${mo}-${d} ${h}:${mi}:${sec}${fraction}${zone}`;
}

/** GPS date and time, which receivers record in UTC. */
export function formatGpsTime(date: string | null, time: string | null): string | null {
  const parts = numbersOf(time);
  if (!parts || parts.length < 3) return null;
  const [h = 0, m = 0, sec = 0] = parts;
  if (h > 24 || m >= 60 || sec >= 61 || h < 0 || m < 0 || sec < 0) return null;
  const pad = (n: number) => String(Math.floor(n)).padStart(2, '0');
  const secText = Number.isInteger(sec)
    ? pad(sec)
    : code`${pad(sec)}${trimNumber(sec % 1, 3).slice(1)}`;
  const clock = code`${pad(h)}:${pad(m)}:${secText}`;
  const day = date?.trim().replace(/^(\d{4}):(\d{2}):(\d{2})$/, '$1-$2-$3');
  return s.utc(day ? code`${day} ${clock}` : clock);
}

/** Decimal degrees as degrees, minutes and seconds with a hemisphere letter. */
export function toDms(value: number, axis: 'lat' | 'lon'): string {
  const hemisphere = axis === 'lat' ? (value < 0 ? s.south : s.north) : value < 0 ? s.west : s.east;
  const size = Math.abs(value);
  let degrees = Math.floor(size);
  const minutesFloat = (size - degrees) * 60;
  let minutes = Math.floor(minutesFloat);
  let seconds = Math.round((minutesFloat - minutes) * 60 * 100) / 100;
  if (seconds >= 60) {
    seconds = 0;
    minutes += 1;
  }
  if (minutes >= 60) {
    minutes = 0;
    degrees += 1;
  }
  return s.dms(degrees, minutes, seconds.toFixed(2), hemisphere);
}

const ORIENTATIONS = [
  s.orientation1,
  s.orientation2,
  s.orientation3,
  s.orientation4,
  s.orientation5,
  s.orientation6,
  s.orientation7,
  s.orientation8,
];

export function orientationLabel(value: number | null): string | null {
  return value === null ? null : (ORIENTATIONS[value - 1] ?? null);
}

/** exifr leaves ColorSpace as the stored number; EXIF defines 1 as sRGB and 65535 as uncalibrated. */
export function colorSpaceLabel(value: string | null): string | null {
  if (value === '1') return s.srgb;
  if (value === '65535') return s.uncalibrated;
  return value;
}

export function formatResolution(
  x: string | null,
  y: string | null,
  unit: string | null,
): string | null {
  const xs = numberOf(x);
  const ys = numberOf(y);
  if (xs === null || xs <= 0) return null;
  const xText = trimNumber(xs, 2);
  const value =
    ys !== null && ys > 0 && ys !== xs ? s.resolutionPair(xText, trimNumber(ys, 2)) : xText;
  const u = (unit ?? '').trim().toLowerCase();
  if (u === '3' || u.startsWith('c')) return s.perCentimetre(value);
  // Unit 1 means the numbers are only an aspect ratio, so no physical unit may be claimed.
  if (u === '1' || u === 'none') return s.noUnit(value);
  // EXIF's default unit, when none is stored, is the inch.
  return s.perInch(value);
}

const GROUP_LABELS: Record<TagGroup, string> = {
  ifd0: code`EXIF`,
  exif: code`EXIF`,
  gps: code`GPS`,
  ifd1: code`EXIF`,
  xmp: code`XMP`,
  iptc: code`IPTC`,
  png: code`PNG`,
  jpeg: code`JPEG`,
};

/** The first non-empty value among the named fields, matched without regard to case. */
function pick(tags: Tag[], names: string[], groups?: TagGroup[]): string | null {
  for (const name of names) {
    const wanted = name.toLowerCase();
    const tag = tags.find(
      (t) =>
        t.name.toLowerCase() === wanted &&
        (!groups || groups.includes(t.group)) &&
        t.value !== null &&
        t.value.trim() !== '',
    );
    if (tag?.value) return tag.value.trim();
  }
  return null;
}

/** "Canon" and "Canon EOS R5" read as "Canon EOS R5", not "Canon Canon EOS R5". */
export function cameraName(make: string | null, model: string | null): string | null {
  if (make && model) {
    return model.toLowerCase().startsWith(make.toLowerCase()) ? model : code`${make} ${model}`;
  }
  return model ?? make;
}

function rowsSection(title: string, rows: (ReadoutRow | null)[]): ReadoutSection | null {
  const kept = rows.filter((r): r is ReadoutRow => r !== null);
  return kept.length > 0 ? { kind: 'rows', title, rows: kept } : null;
}

const row = (label: string, value: string | null, extra: Partial<ReadoutRow> = {}) =>
  value ? { label, value, ...extra } : null;

/** Groups what the engine read into what a photographer looks for, then lists every field. */
export function buildReadout(meta: PhotoMetadata): Readout {
  const { tags } = meta;
  const exifOnly: TagGroup[] = ['ifd0', 'exif'];
  const p = (...names: string[]) => pick(tags, names);

  const camera = cameraName(meta.device.make, meta.device.model);
  const lensModel = meta.device.lens;
  const lensRange = formatLensRange(numbersOf(p('LensInfo', 'LensSpecification')) ?? []);

  const exposureTime = numberOf(p('ExposureTime'));
  const shutterApex = numberOf(p('ShutterSpeedValue'));
  const shutter =
    exposureTime !== null
      ? formatShutter(exposureTime)
      : shutterApex !== null
        ? formatShutter(2 ** -shutterApex)
        : null;
  const fNumber = numberOf(p('FNumber'));
  const apertureApex = numberOf(p('ApertureValue'));
  const aperture =
    fNumber !== null
      ? formatAperture(fNumber)
      : apertureApex !== null
        ? formatAperture(Math.SQRT2 ** apertureApex)
        : null;
  const isoNumber = numberOf(p('ISO', 'ISOSpeedRatings', 'PhotographicSensitivity'));
  const iso = isoNumber !== null && isoNumber > 0 ? String(Math.round(isoNumber)) : null;
  const evNumber = numberOf(p('ExposureCompensation', 'ExposureBiasValue'));
  const ev = evNumber === null ? null : formatEv(evNumber);

  const focalNumber = numberOf(p('FocalLength'));
  const focal35 = numberOf(p('FocalLengthIn35mmFormat'));
  const focal =
    focalNumber !== null && focalNumber > 0
      ? focal35 !== null && focal35 > 0 && Math.round(focal35) !== Math.round(focalNumber)
        ? s.focalWith35(trimNumber(focalNumber, 1), trimNumber(focal35, 0))
        : s.focal(trimNumber(focalNumber, 1))
      : null;

  const taken =
    formatExifDate(
      pick(tags, ['DateTimeOriginal'], exifOnly),
      p('SubSecTimeOriginal'),
      p('OffsetTimeOriginal'),
    ) ?? formatExifDate(meta.times.taken);
  const digitized =
    formatExifDate(
      pick(tags, ['CreateDate', 'DateTimeDigitized'], exifOnly),
      p('SubSecTimeDigitized'),
      p('OffsetTimeDigitized'),
    ) ?? formatExifDate(meta.times.digitized);
  const modified =
    formatExifDate(
      pick(tags, ['ModifyDate', 'DateTime'], exifOnly),
      p('SubSecTime'),
      p('OffsetTime'),
    ) ?? formatExifDate(meta.times.modified);
  const gpsTime = formatGpsTime(p('GPSDateStamp'), p('GPSTimeStamp'));

  const sections: ReadoutSection[] = [];

  const stats: ReadoutStat[] = [];
  const exposureLine = [shutter, aperture, iso === null ? null : s.isoValue(iso)]
    .filter((x): x is string => x !== null)
    .join(s.exposureJoin);
  if (camera) stats.push({ label: s.statCamera, value: camera });
  const lensLabel = lensModel ?? lensRange;
  if (lensLabel) stats.push({ label: s.statLens, value: lensLabel });
  if (exposureLine) stats.push({ label: s.statExposure, value: exposureLine });
  if (taken) stats.push({ label: s.statTaken, value: taken });
  if (stats.length > 0) sections.push({ kind: 'stats', title: s.overview, stats });

  const cameraSection = rowsSection(s.camera, [
    row(s.make, meta.device.make),
    row(s.model, meta.device.model),
    row(s.software, meta.device.software),
    row(s.serial, p('BodySerialNumber', 'SerialNumber', 'InternalSerialNumber'), { mono: true }),
    row(s.owner, meta.owner.owner),
  ]);
  const lensSection = rowsSection(s.lens, [
    row(s.lensModel, lensModel),
    row(s.lensMake, p('LensMake')),
    row(s.lensRange, lensRange),
    row(s.focalLength, focal),
    row(s.lensSerial, p('LensSerialNumber'), { mono: true }),
  ]);
  const exposureSection = rowsSection(s.exposure, [
    row(s.shutter, shutter),
    row(s.aperture, aperture),
    row(s.iso, iso),
    row(s.compensation, ev),
    row(s.program, p('ExposureProgram')),
    row(s.exposureMode, p('ExposureMode')),
    row(s.metering, p('MeteringMode')),
    row(s.flash, p('Flash')),
    row(s.whiteBalance, p('WhiteBalance')),
    row(s.sceneType, p('SceneCaptureType')),
  ]);
  const timesSection = rowsSection(s.times, [
    row(s.taken, taken, { mono: true }),
    row(s.digitized, digitized, { mono: true }),
    row(s.modified, modified, { mono: true }),
    row(s.gpsTime, gpsTime, { mono: true }),
  ]);
  for (const section of [cameraSection, lensSection, exposureSection]) {
    if (section) sections.push(section);
  }
  if (timesSection) {
    sections.push(timesSection);
    if (taken || digitized || modified)
      sections.push({ kind: 'note', tone: 'info', text: s.timesHint });
  }

  if (meta.gps) {
    const { latitude, longitude, altitude } = meta.gps;
    const direction = numberOf(p('GPSImgDirection'));
    const locationSection = rowsSection(s.location, [
      row(s.coordinates, code`${latitude.toFixed(6)}, ${longitude.toFixed(6)}`, {
        mono: true,
        copy: true,
      }),
      row(s.latitude, toDms(latitude, 'lat'), { mono: true }),
      row(s.longitude, toDms(longitude, 'lon'), { mono: true }),
      row(
        s.altitude,
        altitude === null
          ? null
          : altitude < 0
            ? s.belowSea(trimNumber(-altitude, 1))
            : s.aboveSea(trimNumber(altitude, 1)),
      ),
      row(
        s.direction,
        direction !== null && direction >= 0 && direction <= 360
          ? s.degrees(trimNumber(direction, 1))
          : null,
      ),
    ]);
    if (locationSection) sections.push(locationSection);
    sections.push({ kind: 'note', tone: 'info', text: s.locationNote });
  }

  const width = numberOf(p('ExifImageWidth', 'PixelXDimension', 'ImageWidth'));
  const height = numberOf(p('ExifImageHeight', 'PixelYDimension', 'ImageHeight', 'ImageLength'));
  const pictureSection = rowsSection(s.picture, [
    row(s.format, meta.container.toUpperCase()),
    row(
      s.storedSize,
      width !== null && height !== null && width > 0 && height > 0
        ? s.pixelSize(width.toLocaleString('en-US'), height.toLocaleString('en-US'))
        : null,
    ),
    row(s.orientation, orientationLabel(meta.orientation)),
    row(s.colorSpace, colorSpaceLabel(p('ColorSpace'))),
    row(s.resolution, formatResolution(p('XResolution'), p('YResolution'), p('ResolutionUnit'))),
    row(s.thumbnail, meta.hasThumbnail ? s.yes : null),
  ]);
  if (pictureSection) sections.push(pictureSection);

  const place = ['Sublocation', 'City', 'State', 'Province-State', 'Country']
    .map((name) => p(name))
    .filter((x): x is string => x !== null);
  const descriptionSection = rowsSection(s.description, [
    row(s.titleField, p('ObjectName', 'title')),
    row(s.headline, p('Headline')),
    row(s.caption, p('Caption', 'ImageDescription', 'description')),
    row(s.keywords, p('Keywords', 'subject')),
    row(s.artist, meta.owner.artist),
    row(s.copyright, meta.owner.copyright),
    row(s.credit, p('Credit')),
    row(s.place, place.length > 0 ? [...new Set(place)].join(code`, `) : null),
  ]);
  if (descriptionSection) sections.push(descriptionSection);

  if (tags.length > 0) {
    const shown = tags.slice(0, MAX_TABLE_ROWS);
    sections.push({
      kind: 'table',
      title: s.allFields,
      columns: [s.group, s.field, s.value],
      rows: shown.map((t) => [GROUP_LABELS[t.group], t.name, t.value ?? s.binary]),
    });
    if (tags.length > shown.length) {
      sections.push({ kind: 'note', tone: 'info', text: s.moreFields(shown.length, tags.length) });
    }
  }

  // The engine finds XMP blocks but does not yet decode their fields, so say so rather than imply
  // the file has nothing in it.
  const hasXmp = meta.blocks.includes('xmp');
  if (hasXmp && tags.length > 0)
    sections.push({ kind: 'note', tone: 'info', text: s.xmpNotListed });

  return {
    summary:
      tags.length > 0
        ? { tone: 'ok', text: s.summaryFound(tags.length) }
        : { tone: 'info', text: hasXmp ? s.summaryXmpOnly : s.summaryNone },
    sections,
  };
}
