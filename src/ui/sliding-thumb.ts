'use client';

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { moves, readyToMove } from '@/lib/motion-moves';

/**
 * For a set of choices with one highlight, such as a segmented control: when
 * `current` changes, the highlight of the new choice travels from the place
 * of the old one instead of jumping.
 *
 * Put the returned ref on the container, `data-choice="<value>"` on each
 * choice and `data-thumb` on the highlight element inside each.
 */
export function useSlidingThumb<T extends HTMLElement>(current: string): RefObject<T | null> {
  const ref = useRef<T>(null);
  const last = useRef(current);

  useLayoutEffect(() => {
    const from = last.current;
    last.current = current;
    if (ref.current && from !== current) moves()?.slideThumb(ref.current, from, current);
  }, [current]);

  // The code that moves the highlight is fetched when a pointer or the
  // keyboard arrives on the control, which is before a choice can be made.
  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    const ready = () => void readyToMove();
    container.addEventListener('pointerenter', ready);
    container.addEventListener('focusin', ready);
    return () => {
      container.removeEventListener('pointerenter', ready);
      container.removeEventListener('focusin', ready);
    };
  }, []);

  return ref;
}
