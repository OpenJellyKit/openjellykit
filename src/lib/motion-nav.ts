/**
 * The motion system for code that navigates or scrolls by itself. Kept apart
 * from ./motion.ts, which every page carries whole: this is imported only by
 * the pieces that need it (the search results, the pages that name a title).
 */

import { motionAllowed, notePageMove, PAGE_MOVE } from './motion';
import { code } from './strings';

/** The name a tool's title carries from a card to its own page. */
export function titleMoveName(category: string, slug: string): string {
  return code`tool-title-${category}-${slug}`;
}

/**
 * The options that make `router.push` a page move, or undefined where motion
 * is not allowed: `router.push(href, pageMove())`.
 */
export function pageMove(): { transitionTypes: string[] } | undefined {
  if (!motionAllowed()) return undefined;
  notePageMove();
  return { transitionTypes: [PAGE_MOVE] };
}

/** `smooth` where motion is allowed, `auto` (a jump) where it is not. */
export function scrollBehavior(): ScrollBehavior {
  return motionAllowed() ? 'smooth' : 'auto';
}
