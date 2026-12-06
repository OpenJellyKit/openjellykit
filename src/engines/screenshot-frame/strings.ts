import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/screenshot-frame', {
  noScreen: 'The screenshot has no size, so there is nothing to frame.',
  tooLarge: 'The framed picture would be too large for this browser to draw.',
});
