/** Geometry of the category strip under the header (see CategoryNav). Pure, so it is tested in Node. */
import { code } from '@/lib/strings';
export { centredScroll, STRIP_SETTLE_MS } from './category-strip-scroll';

/** How wide the fade is at an edge of the strip that has more chips beyond it. */
export const STRIP_FADE_PX = 24;

/** The mask that fades out the edges with more beyond them, or none when everything shows. */
export function edgeMask(more: { start: boolean; end: boolean }): string | undefined {
  if (!more.start && !more.end) return undefined;
  const start = more.start ? code`transparent, #000 ${STRIP_FADE_PX}px` : '#000';
  const end = more.end ? code`#000 calc(100% - ${STRIP_FADE_PX}px), transparent` : '#000';
  return code`linear-gradient(to right, ${start}, ${end})`;
}
