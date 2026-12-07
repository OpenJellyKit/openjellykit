import CODE128_AUTO, {
  type JsBarcodeEncoded,
  type JsBarcodeEncoderConstructor,
  type JsBarcodeEncoderOptions,
  type JsBarcodeRawEncoding,
} from 'jsbarcode/bin/barcodes/CODE128/CODE128_AUTO';
import { CODE39 } from 'jsbarcode/bin/barcodes/CODE39';
import EAN13 from 'jsbarcode/bin/barcodes/EAN_UPC/EAN13';
import EAN8 from 'jsbarcode/bin/barcodes/EAN_UPC/EAN8';
import UPC from 'jsbarcode/bin/barcodes/EAN_UPC/UPC';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { BarcodeFormat, Options } from './options';
import { s } from './strings';

/** Longest text accepted for Code 128 and Code 39; wider codes stop fitting a label or a canvas. */
export const MAX_TEXT_LENGTH = 80;

export const FORMAT_NAMES: Record<BarcodeFormat, string> = {
  code128: s.nameCode128,
  code39: s.nameCode39,
  ean13: s.nameEan13,
  ean8: s.nameEan8,
  upca: s.nameUpca,
};

function unwrapEncoder(
  mod: JsBarcodeEncoderConstructor | { default: JsBarcodeEncoderConstructor },
): JsBarcodeEncoderConstructor {
  return typeof mod === 'function' ? mod : mod.default;
}

/** Direct jsbarcode encoder constructors for the 5 formats this tool supports. */
const ENCODERS: Record<BarcodeFormat, JsBarcodeEncoderConstructor> = {
  code128: unwrapEncoder(CODE128_AUTO),
  code39: CODE39,
  ean13: unwrapEncoder(EAN13),
  ean8: unwrapEncoder(EAN8),
  upca: unwrapEncoder(UPC),
};

const ENCODER_OPTIONS: JsBarcodeEncoderOptions = {
  width: 2,
  height: 100,
  displayValue: true,
  textAlign: 'center',
  textMargin: 2,
  fontSize: 20,
  flat: false,
};

/** Digits without and with the check digit. */
const DIGIT_LENGTHS: Partial<Record<BarcodeFormat, readonly [number, number]>> = {
  ean13: [12, 13],
  ean8: [7, 8],
  upca: [11, 12],
};

const CODE39_ALLOWED = /^[0-9A-Za-z \-.$/+%]$/;

/**
 * The GS1 mod-10 check digit shared by EAN-13, EAN-8 and UPC-A: weights 3 and 1 alternate from
 * the rightmost data digit leftwards, and the check digit brings the sum up to a multiple of ten.
 */
export function gs1CheckDigit(digits: string): number {
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    const digit = digits.charCodeAt(digits.length - 1 - index) - 48;
    sum += digit * (index % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

function describeCharacters(characters: string[]): string {
  return [...new Set(characters)].map((character) => `“${character}”`).join(' ');
}

/**
 * Checks `raw` against what `format` can hold and returns the exact data to encode: digits with
 * the check digit appended or verified, Code 39 in capitals.
 */
export function normaliseValue(format: BarcodeFormat, raw: string): string {
  // A huge paste is refused before any per-character work, so typing stays responsive.
  if (raw.length > MAX_TEXT_LENGTH * 8) throw new ToolError(s.tooLong(MAX_TEXT_LENGTH));
  const value = raw.trim();
  if (value === '') throw new ToolError(s.enterValue);
  const name = FORMAT_NAMES[format];
  const lengths = DIGIT_LENGTHS[format];
  if (lengths) {
    if (!/^[0-9]+$/.test(value)) throw new ToolError(s.digitsOnly(name));
    const [short, full] = lengths;
    if (value.length === short) return value + String(gs1CheckDigit(value));
    if (value.length !== full) throw new ToolError(s.wrongLength(name, short, full));
    const expected = String(gs1CheckDigit(value.slice(0, short)));
    const given = value.slice(short);
    if (given !== expected) throw new ToolError(s.wrongCheck(name, given, expected));
    return value;
  }
  const characters = Array.from(value);
  if (characters.length > MAX_TEXT_LENGTH) throw new ToolError(s.tooLong(MAX_TEXT_LENGTH));
  if (format === 'code39') {
    // Test the characters as typed: upper-casing "ß" would quietly turn it into "SS".
    const bad = characters.filter((character) => !CODE39_ALLOWED.test(character));
    if (bad.length > 0) throw new ToolError(s.code39Characters(describeCharacters(bad)));
    return value.toUpperCase();
  }
  const bad = characters.filter((character) => {
    const point = character.codePointAt(0) ?? 0;
    return point < 32 || point > 126;
  });
  if (bad.length > 0) throw new ToolError(s.code128Characters(describeCharacters(bad)));
  return value;
}

export type BarSegment = {
  /** One character per module: '1' is a bar, '0' a space. */
  bits: string;
  /** The human-readable text printed under this segment; '' for none. */
  text: string;
  align: 'left' | 'center' | 'right';
  /** EAN and UPC guard bars, drawn longer than the rest. */
  guard: boolean;
};

export type EncodedBarcode = {
  format: BarcodeFormat;
  /** The data encoded, including any check digit. */
  value: string;
  segments: BarSegment[];
  /** Total width in modules, without the quiet zone. */
  modules: number;
};

function flattenEncodings(
  encoded: JsBarcodeEncoded,
  out: JsBarcodeRawEncoding[] = [],
): JsBarcodeRawEncoding[] {
  if (Array.isArray(encoded)) {
    for (const item of encoded) flattenEncodings(item, out);
  } else {
    out.push(encoded);
  }
  return out;
}

export function encodeBarcode(format: BarcodeFormat, raw: string): EncodedBarcode {
  const value = normaliseValue(format, raw);
  const Encoder = ENCODERS[format];
  const encoder = new Encoder(value, ENCODER_OPTIONS);
  if (!encoder.valid()) throw new RangeError(format);
  const encodings = flattenEncodings(encoder.encode());
  const retail = format !== 'code128' && format !== 'code39';
  const segments = encodings.map((encoding): BarSegment => {
    const text = encoding.text ?? '';
    const align = encoding.options?.textAlign;
    return {
      bits: encoding.data ?? '',
      text,
      align: align === 'left' ? 'left' : align === 'right' ? 'right' : 'center',
      guard: retail && text === '',
    };
  });
  const modules = segments.reduce((total, segment) => total + segment.bits.length, 0);
  return { format, value, segments, modules };
}

export type LayoutOptions = {
  moduleWidth: number;
  barHeight: number;
  /** Quiet zone on each side, in modules. */
  margin: number;
  showText: boolean;
  fontSize: number;
};

export type BarcodeLayout = {
  width: number;
  height: number;
  bars: { x: number; y: number; width: number; height: number }[];
  labels: { x: number; y: number; text: string; anchor: 'start' | 'middle' | 'end' }[];
  fontSize: number;
};

const TEXT_GAP = 4;

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(Number.isFinite(value) ? value : min)));
}

/** Where every bar and label goes, in whole pixels, for both the canvas and the SVG. */
export function layoutBarcode(encoded: EncodedBarcode, options: LayoutOptions): BarcodeLayout {
  const unit = clampInt(options.moduleWidth, 1, 6);
  const barHeight = clampInt(options.barHeight, 20, 400);
  const margin = clampInt(options.margin, 0, 30) * unit;
  const fontSize = clampInt(options.fontSize, 8, 48);
  const showText = options.showText && encoded.segments.some((segment) => segment.text !== '');
  const guardExtra = showText ? Math.round(fontSize / 2) : 0;
  const top = margin;
  const textBaseline = top + barHeight + TEXT_GAP + fontSize;
  const height = (showText ? textBaseline : top + barHeight) + margin;
  const bars: BarcodeLayout['bars'] = [];
  const labels: BarcodeLayout['labels'] = [];
  let cursor = margin;
  for (const segment of encoded.segments) {
    const segmentWidth = segment.bits.length * unit;
    const barLength = barHeight + (segment.guard ? guardExtra : 0);
    let run = 0;
    for (let index = 0; index <= segment.bits.length; index += 1) {
      if (segment.bits[index] === '1') {
        run += 1;
      } else if (run > 0) {
        bars.push({
          x: cursor + (index - run) * unit,
          y: top,
          width: run * unit,
          height: barLength,
        });
        run = 0;
      }
    }
    if (showText && segment.text !== '') {
      const x =
        segment.align === 'left'
          ? cursor
          : segment.align === 'right'
            ? cursor + segmentWidth
            : cursor + segmentWidth / 2;
      const anchor =
        segment.align === 'left' ? 'start' : segment.align === 'right' ? 'end' : 'middle';
      labels.push({ x, y: textBaseline, text: segment.text, anchor });
    }
    cursor += segmentWidth;
  }
  return { width: cursor + margin, height, bars, labels, fontSize };
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** A standalone SVG of the layout. Colors are the field's #rrggbb values. */
export function barcodeToSvg(
  layout: BarcodeLayout,
  colors: { dark: string; light: string },
): string {
  const dark = escapeXml(colors.dark);
  const light = escapeXml(colors.light);
  const bars = layout.bars
    .map(
      (bar) => code`<rect x="${bar.x}" y="${bar.y}" width="${bar.width}" height="${bar.height}"/>`,
    )
    .join('');
  const labels = layout.labels
    .map(
      (label) =>
        code`<text x="${label.x}" y="${label.y}" text-anchor="${label.anchor}">${escapeXml(label.text)}</text>`,
    )
    .join('');
  const text =
    layout.labels.length > 0
      ? code`<g fill="${dark}" font-family="monospace" font-size="${layout.fontSize}">${labels}</g>`
      : '';
  return code`<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="${light}"/><g fill="${dark}">${bars}</g>${text}</svg>`;
}

/**
 * WCAG relative luminance of a #rrggbb color, or null for anything else. Written out here rather
 * than taken from the css-color engine, whose full color parser would outweigh this whole tool.
 */
export function luminance(hex: string): number | null {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return null;
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Things that would make the barcode hard to scan, as sentences. */
export function scanWarnings(
  options: Pick<Options, 'dark' | 'light' | 'margin' | 'moduleWidth'>,
): string[] {
  const warnings: string[] = [];
  const dark = luminance(options.dark);
  const light = luminance(options.light);
  // A color the picker cannot produce is not worth a warning of its own.
  if (dark !== null && light !== null) {
    const ratio = (Math.max(dark, light) + 0.05) / (Math.min(dark, light) + 0.05);
    if (ratio < 3) warnings.push(s.lowContrast);
    else if (dark > light) warnings.push(s.inverted);
  }
  if (options.margin < 10) warnings.push(s.narrowMargin);
  if (options.moduleWidth < 2) warnings.push(s.thinBars);
  return warnings;
}
