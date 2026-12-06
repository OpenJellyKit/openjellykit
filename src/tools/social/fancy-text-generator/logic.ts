import { STYLE_IDS, applyStyle, styleCoverage, type StyleId } from '@/engines/unicode-text-styles';
import type { Group } from './options';

/** Which groups each style is listed under, besides "all". A style may be in several. */
const STYLE_GROUPS: Record<StyleId, readonly Group[]> = {
  bold: ['bold'],
  italic: ['italic'],
  boldItalic: ['bold', 'italic'],
  sans: ['other'],
  sansBold: ['bold'],
  sansItalic: ['italic'],
  sansBoldItalic: ['bold', 'italic'],
  script: ['cursive'],
  boldScript: ['cursive', 'bold'],
  fraktur: ['other'],
  boldFraktur: ['other', 'bold'],
  doubleStruck: ['other'],
  monospace: ['other'],
  circled: ['bubble'],
  negativeCircled: ['bubble'],
  squared: ['bubble'],
  negativeSquared: ['bubble'],
  parenthesized: ['bubble'],
  fullwidth: ['other'],
  smallCaps: ['small'],
  superscript: ['small'],
  upsideDown: ['upsideDown'],
  strikethrough: ['lines'],
  underline: ['lines'],
  doubleUnderline: ['lines'],
  slash: ['lines'],
  overline: ['lines'],
};

export function stylesIn(group: Group): StyleId[] {
  return STYLE_IDS.filter((id) => group === 'all' || STYLE_GROUPS[id].includes(group));
}

export type StyledText = {
  style: StyleId;
  text: string;
  /** Plain letters and digits from the input that this style has no form for. */
  keptAsTyped: string[];
};

const ALPHANUMERIC = /[A-Za-z0-9]/g;
const MAX_LISTED = 12;

function keptAsTyped(style: StyleId, distinct: readonly string[]): string[] {
  const coverage = styleCoverage(style);
  if (coverage.letters && coverage.digits) return [];
  return (
    distinct
      // Small caps keeps capitals as capitals on purpose; only small letters are converted.
      .filter((char) => !(style === 'smallCaps' && char >= 'A' && char <= 'Z'))
      .filter((char) => applyStyle(char, style) === char)
      .sort()
      .slice(0, MAX_LISTED)
  );
}

/** Writes the text in every style of a group, in a fixed order. */
export function renderStyles(text: string, group: Group): StyledText[] {
  if (!text) return [];
  const distinct = [...new Set(text.match(ALPHANUMERIC) ?? [])];
  return stylesIn(group).map((style) => ({
    style,
    text: applyStyle(text, style),
    keptAsTyped: keptAsTyped(style, distinct),
  }));
}
