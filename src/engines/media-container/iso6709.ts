import type { GeoLocation } from './types';

const PART = /^([+-])(\d+)(\.\d+)?/;

/**
 * Degrees from one ISO 6709 coordinate. The number of whole digits says the form: degrees,
 * degrees and minutes, or degrees, minutes and seconds (2/4/6 digits for latitude, 3/5/7 for
 * longitude).
 */
function degrees(sign: string, whole: string, fraction: string, degreeDigits: number) {
  const extra = whole.length - degreeDigits;
  if (extra !== 0 && extra !== 2 && extra !== 4) return null;
  const value = Number(whole + fraction);
  let result: number;
  if (extra === 0) {
    result = value;
  } else if (extra === 2) {
    const d = Math.floor(value / 100);
    const m = value - d * 100;
    if (m >= 60) return null;
    result = d + m / 60;
  } else {
    const d = Math.floor(value / 10000);
    const m = Math.floor((value - d * 10000) / 100);
    const sec = value - d * 10000 - m * 100;
    if (m >= 60 || sec >= 60) return null;
    result = d + m / 60 + sec / 3600;
  }
  return sign === '-' ? -result : result;
}

/** Parses an ISO 6709 point such as `+37.7749-122.4194+010.000/`. Null when it is not one. */
export function parseIso6709(text: string): GeoLocation | null {
  const raw = text.trim();
  let rest = raw;
  const parts: { sign: string; whole: string; fraction: string }[] = [];
  for (let i = 0; i < 3; i++) {
    const match = PART.exec(rest);
    if (!match) break;
    parts.push({ sign: match[1] ?? '+', whole: match[2] ?? '', fraction: match[3] ?? '' });
    rest = rest.slice(match[0].length);
  }
  const [lat, lon, alt] = parts;
  if (!lat || !lon) return null;
  const latitude = degrees(lat.sign, lat.whole, lat.fraction, 2);
  const longitude = degrees(lon.sign, lon.whole, lon.fraction, 3);
  if (latitude === null || longitude === null) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  const altitude = alt ? Number(`${alt.sign}${alt.whole}${alt.fraction}`) : null;
  return { latitude, longitude, altitude, raw };
}
