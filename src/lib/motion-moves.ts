/**
 * The way to the moves script makes itself (./motion-flip.ts): they are
 * fetched the first time one becomes likely and used only if they have
 * arrived. Kept apart from ./motion.ts, which every page carries whole.
 */

import { motionAllowed } from './motion';
import type * as MotionFlip from './motion-flip';

type Moves = typeof MotionFlip;
let loaded: Moves | null = null;
let loading: Promise<Moves | null> | undefined;

/**
 * Starts loading the script-driven moves. Call it when a move has become
 * likely: the pointer arrives on a control whose highlight travels, a list
 * gets its first rows. It costs nothing to call again, and does nothing where
 * motion is not allowed.
 *
 * It returns the load, for a caller that must note where things are the
 * moment the moves arrive (a list's rows): it resolves to them, or to null if
 * they could not be fetched. Nobody else waits for it.
 */
export function readyToMove(): Promise<Moves | null> | undefined {
  if (!loaded && motionAllowed()) {
    loading ??= import('./motion-flip').then(
      (module) => (loaded = module),
      () => {
        // Offline or interrupted: things change place without the slide. Try again next time.
        loading = undefined;
        return null;
      },
    );
  }
  return loading;
}

/**
 * The script-driven moves, or null until they have loaded. Nothing waits for
 * them: `moves()?.slideBy(row, 0, 40)` moves the row if it can and otherwise
 * leaves it where the layout has already put it.
 */
export function moves(): Moves | null {
  return loaded;
}
