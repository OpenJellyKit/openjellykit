import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

export type FontFormat = 'ttf' | 'otf' | 'woff' | 'woff2';

export type NameKey =
  | 'fontFamily'
  | 'fontSubfamily'
  | 'fullName'
  | 'postscriptName'
  | 'version'
  | 'preferredFamily'
  | 'preferredSubfamily'
  | 'designer'
  | 'manufacturer'
  | 'copyright'
  | 'trademark'
  | 'license'
  | 'licenseURL'
  | 'vendorURL'
  | 'designerURL'
  | 'description'
  | 'sampleText';

/** The name-table entries shown, in this order. */
export const NAME_KEYS: readonly NameKey[] = [
  'fontFamily',
  'fontSubfamily',
  'fullName',
  'postscriptName',
  'version',
  'preferredFamily',
  'preferredSubfamily',
  'designer',
  'manufacturer',
  'copyright',
  'trademark',
  'license',
  'licenseURL',
  'vendorURL',
  'designerURL',
  'description',
  'sampleText',
];

export type FontAxis = { tag: string; name: string; min: number; default: number; max: number };

/** Everything the page shows about a font. Plain data, so it crosses from the worker intact. */
export type FontReport = {
  format: FontFormat;
  names: { key: NameKey; value: string }[];
  metrics: {
    unitsPerEm: number;
    ascent: number;
    descent: number;
    lineGap: number;
    capHeight: number;
    xHeight: number;
    italicAngle: number;
    underlinePosition: number;
    underlineThickness: number;
  };
  weightClass: number | null;
  widthClass: number | null;
  /** The OS/2 fsType bits, or null when the table is missing. */
  fsType: number | null;
  glyphCount: number;
  /** Unicode code points the font maps, ascending. */
  codePoints: number[];
  features: string[];
  axes: FontAxis[];
};

/** Long name-table entries (licence texts run to pages) are cut to this many characters. */
export const MAX_NAME_LENGTH = 2000;

/** Reads the signature at the start of the file. */
export function detectFormat(bytes: Uint8Array): FontFormat {
  if (bytes.length < 12) throw new ToolError(s.tooShort);
  const tag = String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0, bytes[3] ?? 0);
  if (tag === '\u0000\u0001\u0000\u0000' || tag === 'true') return 'ttf';
  if (tag === 'OTTO') return 'otf';
  if (tag === 'wOFF') return 'woff';
  if (tag === 'wOF2') return 'woff2';
  if (tag === 'ttcf') throw new ToolError(s.collection);
  throw new ToolError(s.unknownFormat);
}

const finite = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

/** The English entry of a name record, or the first entry in any language. */
function pickName(record: unknown): string | null {
  if (record === null || typeof record !== 'object') return null;
  const entries = record as Record<string, unknown>;
  const english = entries.en;
  const value =
    typeof english === 'string'
      ? english
      : Object.values(entries).find((entry): entry is string => typeof entry === 'string');
  if (value === undefined) return null;
  const clean = value.replace(/\0/g, '').trim();
  if (!clean) return null;
  return clean.length > MAX_NAME_LENGTH ? `${clean.slice(0, MAX_NAME_LENGTH)}…` : clean;
}

function read(object: unknown, key: string): unknown {
  if (object === null || typeof object !== 'object') return undefined;
  try {
    return Reflect.get(object, key);
  } catch {
    // fontkit decodes tables on first access and throws for a damaged one.
    return undefined;
  }
}

/** Parses a font with fontkit (loaded on first use) and returns its report. */
export async function inspectFont(bytes: Uint8Array): Promise<FontReport> {
  const format = detectFormat(bytes);
  const fontkit = (await import('@pdf-lib/fontkit')).default;
  let font: unknown;
  try {
    font = fontkit.create(bytes);
  } catch (error) {
    throw new ToolError(s.unreadable, { cause: error });
  }
  if (read(font, 'fonts') !== undefined) throw new ToolError(s.collection);

  const records = read(read(font, 'name'), 'records');
  const names: FontReport['names'] = [];
  for (const key of NAME_KEYS) {
    const value = pickName(read(records, key));
    if (value !== null) names.push({ key, value });
  }

  let codePoints: number[];
  let glyphCount: number;
  try {
    const set = read(font, 'characterSet');
    codePoints = Array.isArray(set)
      ? [...new Set(set.filter((point): point is number => Number.isInteger(point)))].sort(
          (a, b) => a - b,
        )
      : [];
    glyphCount = finite(read(font, 'numGlyphs'));
  } catch (error) {
    throw new ToolError(s.unreadable, { cause: error });
  }
  // A truncated WOFF2 decodes to empty tables instead of throwing; every real font has
  // at least one glyph and a units-per-em value.
  if (glyphCount < 1 || finite(read(font, 'unitsPerEm')) <= 0) throw new ToolError(s.unreadable);

  const rawFeatures = read(font, 'availableFeatures');
  const features = Array.isArray(rawFeatures)
    ? [...new Set(rawFeatures.filter((tag): tag is string => typeof tag === 'string'))].sort()
    : [];

  const rawAxes = read(font, 'variationAxes');
  const axes: FontAxis[] = [];
  if (rawAxes && typeof rawAxes === 'object')
    for (const [tag, axis] of Object.entries(rawAxes as Record<string, unknown>))
      axes.push({
        tag,
        name: typeof read(axis, 'name') === 'string' ? String(read(axis, 'name')) : tag,
        min: finite(read(axis, 'min')),
        default: finite(read(axis, 'default')),
        max: finite(read(axis, 'max')),
      });

  const os2 = read(font, 'OS/2');
  const osNumber = (key: string) => {
    const value = read(os2, key);
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  };

  return {
    format,
    names,
    metrics: {
      unitsPerEm: finite(read(font, 'unitsPerEm')),
      ascent: finite(read(font, 'ascent')),
      descent: finite(read(font, 'descent')),
      lineGap: finite(read(font, 'lineGap')),
      capHeight: finite(read(font, 'capHeight')),
      xHeight: finite(read(font, 'xHeight')),
      italicAngle: finite(read(font, 'italicAngle')),
      underlinePosition: finite(read(font, 'underlinePosition')),
      underlineThickness: finite(read(font, 'underlineThickness')),
    },
    weightClass: osNumber('usWeightClass'),
    widthClass: osNumber('usWidthClass'),
    fsType: fsTypeBits(read(os2, 'fsType')),
    glyphCount,
    codePoints,
    features,
    axes,
  };
}

/** fontkit decodes fsType either as a number or as an object of named flags. */
function fsTypeBits(value: unknown): number | null {
  if (typeof value === 'number') return value;
  if (value === null || typeof value !== 'object') return null;
  const flag = (key: string) => read(value, key) === true;
  return (
    (flag('noEmbedding') ? 0x2 : 0) |
    (flag('viewOnly') ? 0x4 : 0) |
    (flag('editable') ? 0x8 : 0) |
    (flag('noSubsetting') ? 0x100 : 0) |
    (flag('bitmapOnly') ? 0x200 : 0)
  );
}

/** What the OS/2 fsType field allows, in words. */
export function describeEmbedding(fsType: number): string {
  // The usage bits are meant to be exclusive; when several are set, the least restrictive wins.
  const base =
    fsType & 0x8
      ? s.embedEditable
      : fsType & 0x4
        ? s.embedPreview
        : fsType & 0x2
          ? s.embedRestricted
          : s.embedInstallable;
  let text = base;
  if (fsType & 0x100) text = s.embedWith(text, s.embedNoSubset);
  if (fsType & 0x200) text = s.embedWith(text, s.embedBitmap);
  return text;
}

export function formatName(format: FontFormat): string {
  switch (format) {
    case 'ttf':
      return s.formatTtf;
    case 'otf':
      return s.formatOtf;
    case 'woff':
      return s.formatWoff;
    case 'woff2':
      return s.formatWoff2;
  }
}

const NAME_LABELS: Record<NameKey, string> = {
  fontFamily: s.nameFamily,
  fontSubfamily: s.nameSubfamily,
  fullName: s.nameFull,
  postscriptName: s.namePostscript,
  version: s.nameVersion,
  preferredFamily: s.namePreferredFamily,
  preferredSubfamily: s.namePreferredSubfamily,
  designer: s.nameDesigner,
  manufacturer: s.nameManufacturer,
  copyright: s.nameCopyright,
  trademark: s.nameTrademark,
  license: s.nameLicense,
  licenseURL: s.nameLicenseUrl,
  vendorURL: s.nameVendorUrl,
  designerURL: s.nameDesignerUrl,
  description: s.nameDescription,
  sampleText: s.nameSampleText,
};

export function displayName(report: FontReport, fileName: string): string {
  const find = (key: NameKey) => report.names.find((entry) => entry.key === key)?.value;
  return find('fullName') ?? find('fontFamily') ?? fileName;
}

const units = (value: number) => formatNumber(value, 0);

export function buildReadout(report: FontReport, fileName: string, bytes: number): Readout {
  const metricRows: ReadoutRow[] = [
    { label: s.unitsPerEm, value: units(report.metrics.unitsPerEm) },
    { label: s.ascent, value: units(report.metrics.ascent) },
    { label: s.descent, value: units(report.metrics.descent) },
    { label: s.lineGap, value: units(report.metrics.lineGap) },
    { label: s.capHeight, value: units(report.metrics.capHeight) },
    { label: s.xHeight, value: units(report.metrics.xHeight) },
    { label: s.italicAngle, value: formatNumber(report.metrics.italicAngle, 2) },
    { label: s.underlinePosition, value: units(report.metrics.underlinePosition) },
    { label: s.underlineThickness, value: units(report.metrics.underlineThickness) },
  ];
  if (report.weightClass !== null)
    metricRows.push({ label: s.weightClass, value: units(report.weightClass) });
  if (report.widthClass !== null)
    metricRows.push({ label: s.widthClass, value: units(report.widthClass) });
  if (report.fsType !== null)
    metricRows.push({ label: s.embedding, value: describeEmbedding(report.fsType) });

  const readout: Readout = {
    summary: {
      tone: 'ok',
      text: s.summary(displayName(report, fileName), formatName(report.format)),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.glyphsLabel, value: formatNumber(report.glyphCount, 0) },
          { label: s.charactersLabel, value: formatNumber(report.codePoints.length, 0) },
          { label: s.formatLabel, value: formatName(report.format) },
          { label: s.sizeLabel, value: s.fileSize(bytes) },
        ],
      },
      {
        kind: 'rows',
        title: s.names,
        rows:
          report.names.length > 0
            ? report.names.map((entry) => ({
                label: NAME_LABELS[entry.key],
                value: entry.value,
                copy: true,
              }))
            : [{ label: s.nameFamily, value: s.noName }],
      },
      { kind: 'rows', title: s.metrics, rows: metricRows },
    ],
  };
  if (report.axes.length > 0)
    readout.sections.push({
      kind: 'table',
      title: s.axes,
      columns: [s.axisName, s.axisTag, s.axisMin, s.axisDefault, s.axisMax],
      rows: report.axes.map((axis) => [
        axis.name,
        axis.tag,
        formatNumber(axis.min, 2),
        formatNumber(axis.default, 2),
        formatNumber(axis.max, 2),
      ]),
      numeric: [2, 3, 4],
    });
  return readout;
}

/** `U+0041`, with at least four hex digits as Unicode writes them. */
export function codePointLabel(point: number): string {
  return code`U+${point.toString(16).toUpperCase().padStart(4, '0')}`;
}

/**
 * Code points that draw nothing visible on their own (controls, spaces, joiners,
 * combining marks) would leave a blank cell, so they are shown on a dotted circle.
 */
export function displayCharacter(point: number): string {
  const character = String.fromCodePoint(point);
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\p{Co}]/u.test(character)) return '';
  if (/\p{M}/u.test(character)) return `\u25CC${character}`;
  if (/\p{Zs}/u.test(character)) return '';
  return character;
}

/** The CSS font-feature-settings value for the features turned on. */
export function featureSettings(tags: readonly string[]): string {
  const valid = tags.filter((tag) => /^[\x20-\x7e]{4}$/.test(tag) && !/["\\]/.test(tag));
  return valid.length === 0 ? 'normal' : valid.map((tag) => code`"${tag}" 1`).join(', ');
}
