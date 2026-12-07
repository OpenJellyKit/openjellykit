import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const MODE_LABELS = {
  convert: s.modeConvert,
  mojibake: s.modeMojibake,
} as const;

export type ToolMode = keyof typeof MODE_LABELS;

export const SOURCE_ENCODING_LABELS = {
  auto: s.sourceAutoBase,
  'utf-8': s.encUtf8,
  'utf-16le': s.encUtf16le,
  'utf-16be': s.encUtf16be,
  'utf-32le': s.encUtf32leBom,
  'utf-32be': s.encUtf32beBom,
  'windows-1252': s.encWindows1252,
  'iso-8859-1': s.encIso88591,
  'iso-8859-15': s.encIso885915,
  'windows-1250': s.encWindows1250,
  'windows-1251': s.encWindows1251,
  'koi8-r': s.encKoi8r,
  shift_jis: s.encShiftJis,
  'euc-jp': s.encEucJp,
  gbk: s.encGbk,
  big5: s.encBig5,
  'euc-kr': s.encEucKr,
} as const;

export type SourceEncodingId = keyof typeof SOURCE_ENCODING_LABELS;

export const TARGET_ENCODING_LABELS = {
  'utf-8': s.encUtf8,
  'utf-8-bom': s.encUtf8Bom,
  'utf-16le-bom': s.encUtf16leBom,
  'utf-16le': s.encUtf16le,
  'utf-16be-bom': s.encUtf16beBom,
  'utf-16be': s.encUtf16be,
  'utf-32le-bom': s.encUtf32leBom,
  'utf-32be-bom': s.encUtf32beBom,
  'windows-1252': s.encWindows1252,
  'iso-8859-1': s.encIso88591,
  'iso-8859-15': s.encIso885915,
  'windows-1250': s.encWindows1250,
  'windows-1251': s.encWindows1251,
  ascii: s.encAscii,
} as const;

export type TargetEncodingId = keyof typeof TARGET_ENCODING_LABELS;

export const FALLBACK_LABELS = {
  replace: s.fallbackReplace,
  entity: s.fallbackEntity,
  escape: s.fallbackEscape,
  strip: s.fallbackStrip,
} as const;

export type FallbackStrategy = keyof typeof FALLBACK_LABELS;

export const fields = {
  mode: field.select(s.modeLabel, MODE_LABELS, 'convert'),
  sourceEncoding: field.select(s.sourceEncodingLabel, SOURCE_ENCODING_LABELS, 'auto'),
  targetEncoding: field.select(s.targetEncodingLabel, TARGET_ENCODING_LABELS, 'utf-8'),
  fallback: field.select(s.fallbackLabel, FALLBACK_LABELS, 'replace'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
