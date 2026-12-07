/**
 * Image tone: histograms and their statistics, Levels and tone-curve tables, and colour balance
 * (grey world, white patch, a chosen neutral) on straight RGBA. The pixel functions are pure and
 * run anywhere; the browser functions decode with `@/engines/pixel-effects`, work in a worker and
 * encode. See README.md.
 */

export {
  applyLuts,
  channelStats,
  composeLuts,
  curveLut,
  histogram,
  identityLut,
  isIdentityLut,
  levelsLut,
  luma601,
  NEUTRAL_LEVELS,
  percentile,
  type ChannelLuts,
  type ChannelStats,
  type CurvePoint,
  type Histogram,
  type Levels,
  type Lut,
  type Pixels,
} from './tone';
export {
  balanceGains,
  gainLut,
  gainLuts,
  gainsFor,
  grayWorldReference,
  hexToLinear,
  linearToByte,
  luminance,
  MAX_GAIN,
  MIN_GAIN,
  neutralGains,
  SRGB_TO_LINEAR,
  WHITE_PATCH_SHARE,
  whiteBalance,
  whitePatchReference,
  type Balance,
  type Gains,
  type LinearRgb,
} from './balance';
export { applyLutsInWorker } from './worker-client';
export { fileHistogram, whiteBalanceFile, type FileHistogram, type ToneFile } from './browser';
