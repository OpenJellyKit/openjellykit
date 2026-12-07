import type { Srgb, Srgba } from './srgb';

const clamp01 = (value: number) => (value > 0 ? (value < 1 ? value : 1) : 0);

/** Signed sRGB-to-linear transfer function so extended (out-of-gamut) sRGB stays invertible. */
function srgbToLinear(channel: number): number {
  const abs = Math.abs(channel);
  if (abs <= 0.04045) return channel / 12.92;
  return (Math.sign(channel) || 1) * ((abs + 0.055) / 1.055) ** 2.4;
}

/** Signed linear-to-sRGB transfer function. */
function linearToSrgb(channel: number): number {
  const abs = Math.abs(channel);
  if (abs > 0.0031308) return (Math.sign(channel) || 1) * (1.055 * abs ** (1 / 2.4) - 0.055);
  return channel * 12.92;
}

/**
 * Björn Ottosson's OKLab to linear sRGB conversion.
 * Coefficients match CSS Color 4 / culori for exact parity.
 */
function oklabToLinearSrgb(l: number, a: number, b: number): Srgb {
  const l_ = l + 0.3963377773761749 * a + 0.2158037573099136 * b;
  const m_ = l - 0.1055613458156586 * a - 0.0638541728258133 * b;
  const s_ = l - 0.0894841775298119 * a - 1.2914855480194092 * b;

  const L = l_ * l_ * l_;
  const M = m_ * m_ * m_;
  const S = s_ * s_ * s_;

  return {
    r: 4.0767416360759574 * L - 3.3077115392580616 * M + 0.2309699031821044 * S,
    g: -1.2684379732850317 * L + 2.6097573492876887 * M - 0.3413193760026573 * S,
    b: -0.0041960761386756 * L - 0.7034186179359362 * M + 1.7076146940746117 * S,
  };
}

/** Allocation-free linear sRGB gamut test for inner binary-search iterations. */
function oklabInLinearGamut(l: number, a: number, b: number): boolean {
  const l_ = l + 0.3963377773761749 * a + 0.2158037573099136 * b;
  const m_ = l - 0.1055613458156586 * a - 0.0638541728258133 * b;
  const s_ = l - 0.0894841775298119 * a - 1.2914855480194092 * b;

  const L = l_ * l_ * l_;
  const M = m_ * m_ * m_;
  const S = s_ * s_ * s_;

  const r = 4.0767416360759574 * L - 3.3077115392580616 * M + 0.2309699031821044 * S;
  if (r < 0 || r > 1) return false;
  const g = -1.2684379732850317 * L + 2.6097573492876887 * M - 0.3413193760026573 * S;
  if (g < 0 || g > 1) return false;
  const bl = -0.0041960761386756 * L - 0.7034186179359362 * M + 1.7076146940746117 * S;
  return bl >= 0 && bl <= 1;
}

const GAMUT_EPS = 1e-6;
/** Maximum OKLCH chroma inside sRGB is ~0.33; bounding the search avoids wasted iterations. */
const MAX_SRGB_CHROMA = 0.5;
/** 0.5 / 2^16 = 7.6e-6 chroma error, >500x finer than 8-bit sRGB channel resolution. */
const SEARCH_STEPS = 16;

function inLinearGamut(rgb: Srgb, eps = 0): boolean {
  return (
    rgb.r >= -eps &&
    rgb.r <= 1 + eps &&
    rgb.g >= -eps &&
    rgb.g <= 1 + eps &&
    rgb.b >= -eps &&
    rgb.b <= 1 + eps
  );
}

/** OKLCH lightness (0..1), chroma and hue (degrees, 0 when there is none). */
export function toOklchParts(color: Srgb): { l: number; c: number; h: number } {
  const r = srgbToLinear(color.r);
  const g = srgbToLinear(color.g);
  const b = srgbToLinear(color.b);

  const l_ = Math.cbrt(0.412221469470763 * r + 0.5363325372617348 * g + 0.0514459932675022 * b);
  const m_ = Math.cbrt(0.2119034958178252 * r + 0.6806995506452344 * g + 0.1073969535369406 * b);
  const s_ = Math.cbrt(0.0883024591900564 * r + 0.2817188391361215 * g + 0.6299787016738222 * b);

  const l = 0.210454268309314 * l_ + 0.7936177747023054 * m_ - 0.0040720430116193 * s_;
  if (color.r === color.g && color.g === color.b) {
    return { l, c: 0, h: 0 };
  }
  const a = 1.9779985324311684 * l_ - 2.4285922420485799 * m_ + 0.450593709617411 * s_;
  const bVal = 0.0259040424655478 * l_ + 0.7827717124575296 * m_ - 0.8086757549230774 * s_;

  const c = Math.hypot(a, bVal);
  if (c < 1e-12) return { l, c: 0, h: 0 };
  const h = ((Math.atan2(bVal, a) * 180) / Math.PI + 360) % 360;
  return { l, c, h };
}

/**
 * Like `fromOklch`, taking precomputed `cos(hue)` and `sin(hue)` so repeated
 * lightness searches at fixed hue skip redundant trig calls.
 */
export function fromOklchUnit(l: number, c: number, cosH: number, sinH: number): Srgb {
  const L = clamp01(Number.isFinite(l) ? l : 0);
  if (L <= 0) return { r: 0, g: 0, b: 0 };
  if (L >= 1) return { r: 1, g: 1, b: 1 };

  const C = Math.max(0, Number.isFinite(c) ? c : 0);

  const direct = oklabToLinearSrgb(L, C * cosH, C * sinH);
  if (inLinearGamut(direct, GAMUT_EPS)) {
    return {
      r: clamp01(linearToSrgb(direct.r)),
      g: clamp01(linearToSrgb(direct.g)),
      b: clamp01(linearToSrgb(direct.b)),
    };
  }

  let lo = 0;
  let hi = Math.min(C, MAX_SRGB_CHROMA);
  for (let step = 0; step < SEARCH_STEPS; step += 1) {
    const mid = (lo + hi) * 0.5;
    if (oklabInLinearGamut(L, mid * cosH, mid * sinH)) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const fitted = oklabToLinearSrgb(L, lo * cosH, lo * sinH);
  return {
    r: clamp01(linearToSrgb(fitted.r)),
    g: clamp01(linearToSrgb(fitted.g)),
    b: clamp01(linearToSrgb(fitted.b)),
  };
}

/**
 * The displayable sRGB color nearest to an OKLCH color: chroma is lowered via
 * binary search until it fits inside sRGB, keeping lightness and hue.
 */
export function fromOklch(l: number, c: number, h: number): Srgb {
  const H = Number.isFinite(h) ? ((h % 360) + 360) % 360 : 0;
  const rad = (H * Math.PI) / 180;
  return fromOklchUnit(l, c, Math.cos(rad), Math.sin(rad));
}

const NUM_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const PCT_RE = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)%$/i;
const ANGLE_RE = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(deg|rad|grad|turn)?$/i;

/**
 * Zero-dependency parser for CSS Color 4 `oklch(L C H [/ A])` strings, mapping
 * out-of-gamut colors into sRGB via `fromOklch`. Returns `null` for non-oklch input.
 */
export function parseOklchCssColor(input: string): Srgba | null {
  const text = input.trim();
  const lower = text.toLowerCase();
  if (!lower.startsWith('oklch(') || !lower.endsWith(')')) return null;
  const body = text.slice(6, -1).trim();
  if (!body || body.includes(',')) return null;
  const slashParts = body.split('/');
  if (slashParts.length > 2) return null;
  const parts = slashParts[0]!.trim().split(/\s+/);
  if (parts.length !== 3) return null;

  const parseComponent = (token: string, pctScale: number): number | null => {
    if (token.toLowerCase() === 'none') return 0;
    const pct = PCT_RE.exec(token);
    if (pct) {
      const value = Number(pct[1]);
      return Number.isFinite(value) ? value * pctScale : null;
    }
    if (NUM_RE.test(token)) {
      const value = Number(token);
      return Number.isFinite(value) ? value : null;
    }
    return null;
  };

  const l = parseComponent(parts[0]!, 0.01);
  const c = parseComponent(parts[1]!, 0.004); // 100% = 0.4 in CSS Color 4 OKLCH
  if (l === null || c === null) return null;

  let h = 0;
  const hToken = parts[2]!;
  if (hToken.toLowerCase() !== 'none') {
    const angle = ANGLE_RE.exec(hToken);
    if (!angle) return null;
    const raw = Number(angle[1]);
    if (!Number.isFinite(raw)) return null;
    const unit = angle[2]?.toLowerCase();
    h =
      unit === 'rad'
        ? (raw * 180) / Math.PI
        : unit === 'grad'
          ? raw * 0.9
          : unit === 'turn'
            ? raw * 360
            : raw;
  }

  let alpha = 1;
  if (slashParts.length === 2) {
    const aToken = slashParts[1]!.trim();
    if (!aToken || /\s/.test(aToken)) return null;
    const parsedAlpha = parseComponent(aToken, 0.01);
    if (parsedAlpha === null) return null;
    alpha = clamp01(parsedAlpha);
  }

  const rgb = fromOklch(l, Math.max(0, c), h);
  return { r: rgb.r, g: rgb.g, b: rgb.b, alpha };
}
