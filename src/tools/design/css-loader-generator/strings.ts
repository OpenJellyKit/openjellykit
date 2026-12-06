import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/css-loader-generator', {
  style: 'Style',
  ring: 'Spinning ring',
  dualRing: 'Double ring',
  dots: 'Bouncing dots',
  bars: 'Bars',
  pulse: 'Pulse',
  progress: 'Progress bar',
  size: 'Size',
  thickness: 'Thickness',
  color: 'Color',
  track: 'Track color',
  speed: 'One cycle',
  speedHelp: 'Seconds for one full turn or bounce. Lower is faster.',
  label: 'Accessible label',
  labelHelp: 'Read out by screen readers in place of the animation.',
  defaultLabel: 'Loading',
  background: 'Background',
  px: 'px',
  seconds: 's',
  htmlLabel: 'HTML',
  alt: (style: string) => `A ${style} loading animation`,
});
