/**
 * The motion system, for script.
 *
 * Almost all motion on the site is CSS: the tokens and keyframes in
 * src/app/globals.css, used through classes. This module is the little that
 * script has to know: the same figures, whether anything may move at all, and
 * how a navigation is marked as a page move. Every page carries this module
 * whole, so it holds only what the site chrome uses; the rest of the system's
 * script is in ./motion-nav.ts (for code that navigates or scrolls) and
 * ./motion-flip.ts.
 *
 * A few effects cannot be written in CSS, because where a thing starts is only
 * known when it happens: a row sliding to its new place, a thumb travelling
 * between two choices. Those are in ./motion-flip.ts, which is loaded the
 * first time something is about to move (`readyToMove`, then `moves()`, both
 * in ./motion-moves.ts), so a page with nothing moving on it never downloads
 * them.
 *
 * The tokens' figures for script (`DURATION`, `EASING`) are in
 * ./motion-flip.ts, beside the moves that use them, so that no page carries
 * them before something moves; src/lib/motion.test.ts fails if they and the
 * `--motion-*` tokens drift apart. The rules are in docs/SHELLS.md, "Motion".
 */

/** The transition type a page-to-page move carries (see src/site/Link.tsx). */
export const PAGE_MOVE = 'page-move';

/**
 * The type a move carries as well when it starts from a tool's card: the
 * card's title then travels to the top of the tool's page. Without it two
 * pages that happen to list the same tool would trade titles on every move.
 */
export const TITLE_MOVE = 'title-move';

/**
 * Whether anything may move. False on the server, when the system asks for
 * reduced motion, and when the switch in Settings is on (the boot script and
 * `applySettings` put that on <html> as `data-motion="reduce"`).
 */
export function motionAllowed(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.documentElement.dataset.motion !== 'reduce' &&
    !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Call when a page move is about to start. A page that has been scrolled
 * cannot cross-fade into the next one, which opens at its top: the old page
 * would have to slide the whole distance. It is cut instead, and the new page
 * fades in. The stylesheet reads the answer from <html>.
 */
export function notePageMove(): void {
  document.documentElement.dataset.pageMove = window.scrollY > 1 ? 'cut' : 'fade';
}

export type Box = { left: number; top: number; width: number; height: number };
