'use client';

import { cx } from '@/lib/cx';

/*
 * The kit's mark for "done"; the one for "this just changed" is ChangeMark.tsx.
 * Each is the documented pattern for its job (docs/SHELLS.md, "Motion"), and
 * each is a CSS animation, so it is still where motion is not allowed. The
 * parts of the kit that move things from script are in list-motion.ts and
 * sliding-thumb.ts. One module each, so that a page carries only the ones it
 * uses.
 */

/**
 * A check mark that draws itself once, when it appears. The mark for "done":
 * a finished file, a copied value. It is decoration beside words or a state
 * that say the same thing, so it is hidden from assistive technology.
 */
export function DrawnCheck({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cx('size-4 shrink-0', className)}
    >
      <path
        d="M4.5 12.75 9.5 17.5 19.5 6.5"
        pathLength={1}
        className="animate-draw [stroke-dasharray:1]"
      />
    </svg>
  );
}
