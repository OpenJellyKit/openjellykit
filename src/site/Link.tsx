'use client';

import NextLink from 'next/link';
import { useState, type ComponentProps } from 'react';
import { motionAllowed, notePageMove, PAGE_MOVE, TITLE_MOVE } from '@/lib/motion';

const PAGE_MOVES = [PAGE_MOVE];
const TITLE_MOVES = [PAGE_MOVE, TITLE_MOVE];

export type LinkProps = Omit<ComponentProps<typeof NextLink>, 'prefetch' | 'transitionTypes'> & {
  /** The link is a tool's card: its title travels to the top of the page it opens. */
  carriesTitle?: boolean;
};

/**
 * The site's link. Use this instead of `next/link` everywhere.
 *
 * By default the framework fetches the data and code of every link the moment
 * it scrolls into view: three requests per link. A category page lists dozens
 * of tools and every page carries two navigation bars, so that came to between
 * fifty and several hundred background requests per page view, most of them
 * for pages nobody opens.
 *
 * This link fetches nothing until someone shows they mean to follow it, by
 * pointing at it, touching it or moving keyboard focus to it, so keyboard and
 * switch users get the same head start. That is still early enough for the page to be
 * ready by the time the click lands. It does not prefetch while the browser is
 * offline: the request could only fail, and pages saved for offline use are
 * served by the service worker without it.
 *
 * Following a link is also what moves between pages: where motion is allowed,
 * the navigation is marked as a page move, and the layout cross-fades the old
 * page into the new one in browsers that have view transitions (see
 * docs/SHELLS.md, "Motion"). The mark is decided at the same moment of intent,
 * so a visitor who has asked for reduced motion never starts a transition.
 */
export function Link({
  onPointerEnter,
  onTouchStart,
  onFocus,
  onClick,
  carriesTitle,
  ...props
}: LinkProps) {
  // What the visitor's intent has switched on: 1 prefetching, 2 the page move.
  const [armed, setArmed] = useState(0);
  const moves = armed > 1;

  function arm() {
    const next = (armed & 1) | (navigator.onLine ? 1 : 0) | (motionAllowed() ? 2 : 0);
    if (next !== armed) setArmed(next);
  }

  return (
    <NextLink
      {...props}
      // `null` is the framework default (prefetch when visible); `false` is never.
      prefetch={armed & 1 ? null : false}
      transitionTypes={moves ? (carriesTitle ? TITLE_MOVES : PAGE_MOVES) : undefined}
      onPointerEnter={(event) => {
        arm();
        onPointerEnter?.(event);
      }}
      onTouchStart={(event) => {
        arm();
        onTouchStart?.(event);
      }}
      onFocus={(event) => {
        arm();
        onFocus?.(event);
      }}
      onClick={(event) => {
        if (moves && motionAllowed()) notePageMove();
        onClick?.(event);
      }}
    />
  );
}
