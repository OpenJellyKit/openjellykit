'use client';

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { moves, readyToMove } from '@/lib/motion-moves';

/**
 * Moves the rows of a list to their new places when the list changes, and
 * fades out a row that has left.
 *
 * Put the returned ref on the list element and `data-row="<stable id>"` on
 * each row. A row that arrives animates itself with the `animate-row-in`
 * class. Rows that change place slide there; when a row is removed, the rows
 * below slide up to close the gap while a copy of it fades out where it was.
 * The list itself changes at once: nothing in the tool waits for any of this.
 *
 * All of the work is `followRows` in src/lib/motion-flip.ts, which a page
 * fetches only once a list on it has rows: a tool whose list never fills, or
 * a person with motion off, never downloads it.
 */
export function useListMotion<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  const watching = useRef<HTMLElement | null>(null);
  const asked = useRef(false);

  // No dependency list: where the rows are is noted after every render, so a
  // change is always played from where things really were.
  useLayoutEffect(() => {
    const list = ref.current;
    if (watching.current && watching.current !== list) {
      moves()?.unfollowRows(watching.current);
    }
    watching.current = list;
    if (!list) return;
    const flip = moves();
    if (flip) flip.followRows(list);
    else if (!asked.current && list.querySelector('[data-row]')) {
      // There are rows now, so one may soon move: fetch the code that moves
      // them, once, and have it note where they are the moment it arrives, so
      // that the first change is played too.
      const load = readyToMove();
      if (load) {
        asked.current = true;
        load.then((arrived) => {
          if (list.isConnected) arrived?.followRows(list);
        });
      }
    }
  });

  useEffect(
    () => () => {
      if (watching.current) {
        moves()?.unfollowRows(watching.current);
        watching.current = null;
      }
    },
    [],
  );

  return ref;
}
