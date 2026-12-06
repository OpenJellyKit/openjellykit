'use client';

import { useEffect, useRef, useState } from 'react';
import { cx } from '@/lib/cx';
import { s } from '@/strings/ui/file-name';

/** How much of the end of a name always stays in view: the extension and a little before it. */
const TAIL = 9;

/**
 * A file's name on one line. A name too long for its place is shortened in
 * the middle, so that its end (the extension, a page number, "-merged") can
 * still be read: "annual-rep…2026.pdf". A shortened name is a button; pressing
 * it shows the whole name, and pressing again folds it back.
 *
 * The whole name is always in the page for a screen reader and for the
 * browser's find; only its drawing is cut.
 */
export function FileName({ name, className }: { name: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  const head = useRef<HTMLSpanElement>(null);
  const wasCut = useRef(false);
  const turns = useRef(0);
  // By code point, so the cut never falls inside an emoji.
  const characters = [...name];
  const keep = characters.length > TAIL * 2 ? TAIL : 0;
  const start = keep ? characters.slice(0, -keep).join('') : name;
  const end = keep ? characters.slice(-keep).join('') : '';
  const pressable = cut || open;

  useEffect(() => {
    const element = head.current;
    if (!element) return;
    const measure = () => {
      const next = element.scrollWidth > element.clientWidth + 1;
      if (next === wasCut.current) return;
      // A name exactly as wide as its place could be told "cut" and "not cut"
      // in turn as its drawing changes: after a few turns it stays a button.
      turns.current += 1;
      wasCut.current = turns.current > 6 ? true : next;
      setCut(wasCut.current);
    };
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
    // The element is made anew when the name becomes a button, or opens.
  }, [name, open, pressable]);

  // Only a name that is being cut is drawn in two parts. One that fits stays
  // a single run of text, which is also how its fit is measured.
  const drawn = open ? (
    <span className="min-w-0 break-all">{name}</span>
  ) : pressable && end ? (
    <>
      <span ref={head} className="min-w-0 truncate">
        {start}
      </span>
      <span className="shrink-0 whitespace-pre">{end}</span>
    </>
  ) : (
    <span ref={head} className="min-w-0 truncate">
      {name}
    </span>
  );

  if (!pressable) {
    return <span className={cx('flex min-w-0', className)}>{drawn}</span>;
  }
  return (
    <button
      type="button"
      // The two parts are one name: said whole, not as two words.
      aria-label={name}
      aria-expanded={open}
      title={open ? s.shorten : s.showAll}
      onClick={() => setOpen((current) => !current)}
      className={cx(
        'flex max-w-full min-w-0 items-center rounded-xs text-left max-sm:min-h-11 pointer-coarse:min-h-11',
        className,
      )}
    >
      {drawn}
    </button>
  );
}
