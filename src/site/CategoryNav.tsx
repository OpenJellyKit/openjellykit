'use client';

import { usePathname } from 'next/navigation';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { motionAllowed } from '@/lib/motion';
import { centredScroll, STRIP_SETTLE_MS } from './category-strip-scroll';
import { Link } from './Link';

export type CategoryNavItem = { id: string; label: string; hue: number };

/**
 * The category strip under the header. Highlights the section you are in and,
 * where the strip is wider than the screen, brings that section to the middle
 * (at once when the site is opened, by sliding there on a move to another
 * section) and fades the edges that have more. Its words come from the server
 * component that renders it, so the strings table stays out of the script
 * every page loads.
 */
export function CategoryNav({
  items,
  label,
}: {
  items: readonly CategoryNavItem[];
  label: string;
}) {
  const pathname = usePathname();
  const current = pathname.split('/')[1] ?? '';
  const strip = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ start: false, end: false });
  const settled = useRef(false);

  // Before paint, so the strip never shows a first frame scrolled to the start.
  useLayoutEffect(() => {
    const list = strip.current;
    if (!list) return;
    const measure = () => {
      const start = list.scrollLeft > 1;
      const end = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
      setMore((was) => (was.start === start && was.end === end ? was : { start, end }));
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const active = list.querySelector<HTMLElement>('[aria-current="page"]');
    if (active) {
      const box = list.getBoundingClientRect();
      const chip = active.getBoundingClientRect();
      const left = centredScroll(
        {
          left: box.left,
          width: list.clientWidth,
          scrollLeft: list.scrollLeft,
          scrollWidth: list.scrollWidth,
        },
        chip,
      );
      // The first time is not a move: the chip is simply there. On a move to
      // another section the strip slides to it once the page has cross-faded,
      // or jumps where motion is off.
      if (settled.current && motionAllowed()) {
        timer = setTimeout(
          () => list.scrollTo({ left, behavior: motionAllowed() ? 'smooth' : 'auto' }),
          STRIP_SETTLE_MS,
        );
      } else list.scrollLeft = left;
    }
    settled.current = true;
    measure();
    list.addEventListener('scroll', measure, { passive: true });
    const resize = new ResizeObserver(measure);
    resize.observe(list);
    return () => {
      clearTimeout(timer);
      list.removeEventListener('scroll', measure);
      resize.disconnect();
    };
  }, [current]);

  return (
    <nav aria-label={label} className="border-b border-line bg-canvas">
      <ul
        ref={strip}
        data-more-start={more.start || undefined}
        data-more-end={more.end || undefined}
        className="mx-auto flex max-w-[84rem] scroll-px-6 scrollbar-slim items-center gap-1 overflow-x-auto px-3 py-1.5 sm:px-5"
      >
        {items.map((item) => (
          <li key={item.id} className="shrink-0">
            <Link
              href={`/${item.id}/`}
              aria-current={item.id === current ? 'page' : undefined}
              style={{ '--hue': item.hue } as CSSProperties}
              // How it is drawn at rest, pointed at and when it is the section
              // you are in is `.cat-chip`, in the stylesheet.
              className="cat-chip flex h-8 press items-center gap-2 rounded-md px-2.5 text-[13px] font-medium whitespace-nowrap max-sm:h-9"
            >
              <span aria-hidden="true" className="cat-dot size-1.5 rounded-full" />
              <span>{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
