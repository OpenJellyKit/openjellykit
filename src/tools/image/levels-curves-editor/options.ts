import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The channels a person can adjust. `rgb` applies to all three, after each one's own settings. */
export type Channel = 'rgb' | 'red' | 'green' | 'blue';

const shownFor = (channel: Channel) => ({
  when: (v: Record<string, unknown>) => v.channel === channel,
});

const level = (label: string, value: number, channel: Channel, min = 0, max = 255) =>
  field.slider(label, value, { min, max, step: 1 }, shownFor(channel));

const gamma = (channel: Channel) =>
  field.slider(
    s.gamma,
    1,
    { min: 0.1, max: 5, step: 0.01 },
    { ...shownFor(channel), help: s.gammaHelp },
  );

const curve = (label: string, value: number, channel: Channel, help?: string) =>
  field.slider(
    label,
    value,
    { min: 0, max: 255, step: 1 },
    help ? { ...shownFor(channel), help } : shownFor(channel),
  );

export const fields = {
  channel: field.segmented(
    s.channel,
    { rgb: s.rgb, red: s.red, green: s.green, blue: s.blue },
    'rgb',
    { help: s.channelHelp },
  ),
  rgbInBlack: level(s.inBlack, 0, 'rgb', 0, 254),
  rgbInWhite: level(s.inWhite, 255, 'rgb', 1, 255),
  rgbGamma: gamma('rgb'),
  rgbOutBlack: level(s.outBlack, 0, 'rgb'),
  rgbOutWhite: level(s.outWhite, 255, 'rgb'),
  rgbShadows: curve(s.curveShadows, 64, 'rgb', s.curveHelp),
  rgbMidtones: curve(s.curveMidtones, 128, 'rgb'),
  rgbHighlights: curve(s.curveHighlights, 192, 'rgb'),
  redInBlack: level(s.inBlack, 0, 'red', 0, 254),
  redInWhite: level(s.inWhite, 255, 'red', 1, 255),
  redGamma: gamma('red'),
  redOutBlack: level(s.outBlack, 0, 'red'),
  redOutWhite: level(s.outWhite, 255, 'red'),
  redShadows: curve(s.curveShadows, 64, 'red', s.curveHelp),
  redMidtones: curve(s.curveMidtones, 128, 'red'),
  redHighlights: curve(s.curveHighlights, 192, 'red'),
  greenInBlack: level(s.inBlack, 0, 'green', 0, 254),
  greenInWhite: level(s.inWhite, 255, 'green', 1, 255),
  greenGamma: gamma('green'),
  greenOutBlack: level(s.outBlack, 0, 'green'),
  greenOutWhite: level(s.outWhite, 255, 'green'),
  greenShadows: curve(s.curveShadows, 64, 'green', s.curveHelp),
  greenMidtones: curve(s.curveMidtones, 128, 'green'),
  greenHighlights: curve(s.curveHighlights, 192, 'green'),
  blueInBlack: level(s.inBlack, 0, 'blue', 0, 254),
  blueInWhite: level(s.inWhite, 255, 'blue', 1, 255),
  blueGamma: gamma('blue'),
  blueOutBlack: level(s.outBlack, 0, 'blue'),
  blueOutWhite: level(s.outWhite, 255, 'blue'),
  blueShadows: curve(s.curveShadows, 64, 'blue', s.curveHelp),
  blueMidtones: curve(s.curveMidtones, 128, 'blue'),
  blueHighlights: curve(s.curveHighlights, 192, 'blue'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
