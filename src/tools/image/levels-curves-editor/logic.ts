import {
  composeLuts,
  curveLut,
  isIdentityLut,
  levelsLut,
  type ChannelLuts,
  type CurvePoint,
  type Levels,
  type Lut,
} from '@/engines/image-tone';
import { code } from '@/lib/strings';
import type { Channel, Options } from './options';

/** The fixed inputs of the curve's three movable points. */
export const CURVE_INPUTS = [64, 128, 192] as const;

/** Height and width of the curve drawing, in its own units. */
export const GRAPH_SIZE = 255;

export function levelsOf(options: Options, channel: Channel): Levels {
  return {
    inBlack: options[`${channel}InBlack`],
    inWhite: options[`${channel}InWhite`],
    gamma: options[`${channel}Gamma`],
    outBlack: options[`${channel}OutBlack`],
    outWhite: options[`${channel}OutWhite`],
  };
}

/** The curve's points: the two fixed ends and the three the person moves. */
export function curvePoints(options: Options, channel: Channel): CurvePoint[] {
  return [
    [0, 0],
    [CURVE_INPUTS[0], options[`${channel}Shadows`]],
    [CURVE_INPUTS[1], options[`${channel}Midtones`]],
    [CURVE_INPUTS[2], options[`${channel}Highlights`]],
    [255, 255],
  ];
}

/** One channel's own Levels, then its curve. */
export function channelLut(options: Options, channel: Channel): Lut {
  return composeLuts(
    levelsLut(levelsOf(options, channel)),
    curveLut(curvePoints(options, channel)),
  );
}

/**
 * The tables for the whole adjustment: each colour channel's own Levels and curve first, then the
 * RGB Levels and curve on top, so the RGB settings act on the already-balanced channels.
 */
export function adjustmentLuts(options: Options): ChannelLuts {
  const master = channelLut(options, 'rgb');
  return {
    red: composeLuts(channelLut(options, 'red'), master),
    green: composeLuts(channelLut(options, 'green'), master),
    blue: composeLuts(channelLut(options, 'blue'), master),
  };
}

/** The table the curve graph shows for the selected channel: RGB alone, or the channel then RGB. */
export function shownLut(options: Options): Lut {
  if (options.channel === 'rgb') return channelLut(options, 'rgb');
  return adjustmentLuts(options)[options.channel];
}

export function isNoChange(luts: ChannelLuts): boolean {
  return isIdentityLut(luts.red) && isIdentityLut(luts.green) && isIdentityLut(luts.blue);
}

/** An SVG polyline (viewBox 0 0 255 255, y down) through every entry of a table. */
export function curvePath(lut: ArrayLike<number>): string {
  const parts: string[] = [];
  for (let v = 0; v < 256; v++) {
    const x = Math.min(v, GRAPH_SIZE);
    parts.push(code`${v === 0 ? 'M' : 'L'}${x} ${GRAPH_SIZE - (lut[v] ?? 0)}`);
  }
  return parts.join('');
}
