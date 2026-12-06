'use client';

import { CornerDownLeft } from 'lucide-react';
import { useEffect, useRef, type CSSProperties } from 'react';
import { getCategory, isCategoryId } from '@/content/categories';
import { cx } from '@/lib/cx';
import {
  ANSWER_DETAIL_CLASS,
  ANSWER_GROUP_CLASS,
  answerRowClass,
  answerTitleClass,
} from './answer-row';

export type ResultItem = {
  /** Unique within the list. */
  key: string;
  href: string;
  title: string;
  description?: string;
  /** Category id for the colored mark and label, when the item is a tool. */
  category?: string;
  /** Heading shown above the first item of each group. */
  group?: string;
  /** Done in place instead of opening `href` ("Show 14 more"). */
  run?: () => void;
  /** 1, 2 or 3 for the three best tools found, which stand out from the rest. */
  rank?: number;
};

export function optionId(listId: string, index: number): string {
  return `${listId}-option-${index}`;
}

export type SearchResultsProps = {
  listId: string;
  label: string;
  items: readonly ResultItem[];
  activeIndex: number;
  onHover: (index: number) => void;
  onChoose: (item: ResultItem) => void;
  className?: string;
};

/**
 * The listbox half of the search combobox. Focus stays in the input; the
 * active option is conveyed with aria-activedescendant.
 */
export function SearchResults({
  listId,
  label,
  items,
  activeIndex,
  onHover,
  onChoose,
  className,
}: SearchResultsProps) {
  const listRef = useRef<HTMLUListElement>(null);
  // Where the pointer was last seen. Rows arriving, or the page scrolling, put
  // a row under a pointer that has not moved, and browsers report that as a
  // move too: without this, the list moving would take the highlight away from
  // the arrow keys. Noted on `window`, after the row has compared against it.
  const pointer = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const note = (event: MouseEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY };
    };
    window.addEventListener('mousemove', note);
    return () => window.removeEventListener('mousemove', note);
  }, []);

  useEffect(() => {
    listRef.current
      ?.querySelector(`#${CSS.escape(optionId(listId, activeIndex))}`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, listId]);

  // Consecutive items of a group are wrapped in a labelled role="group", so
  // a screen reader says "Favorites" or "Browse" with the option, as the
  // headings do for sighted visitors. A listbox may hold only options and
  // groups, so a heading on its own would be skipped.
  const groups: { name?: string; start: number; items: ResultItem[] }[] = [];
  items.forEach((item, index) => {
    const last = groups[groups.length - 1];
    if (last && last.name === item.group) last.items.push(item);
    else groups.push({ name: item.group, start: index, items: [item] });
  });

  function option(item: ResultItem, index: number) {
    const category =
      item.category && isCategoryId(item.category) ? getCategory(item.category) : null;
    const active = index === activeIndex;
    const level = item.rank ? 'top' : 'rest';
    return (
      <li key={item.key} role="presentation" className={item.rank ? 'pb-1.5' : undefined}>
        <div
          id={optionId(listId, index)}
          role="option"
          aria-selected={active}
          data-active={active || undefined}
          data-rank={item.rank}
          onMouseMove={(event) => {
            const was = pointer.current;
            if (!active && was && (was.x !== event.clientX || was.y !== event.clientY)) {
              onHover(index);
            }
          }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onChoose(item)}
          className={answerRowClass(level, 'cursor-pointer')}
        >
          <span
            aria-hidden="true"
            style={category ? ({ '--hue': category.hue } as CSSProperties) : undefined}
            className={cx('size-2 shrink-0 rounded-full', category ? 'cat-dot' : 'bg-line-strong')}
          />
          <span className="min-w-0 flex-1">
            <span className={cx(answerTitleClass(level), 'truncate')}>{item.title}</span>
            {item.description ? (
              <span className={cx(ANSWER_DETAIL_CLASS, 'truncate')}>{item.description}</span>
            ) : null}
          </span>
          {category ? (
            <span className="hidden shrink-0 font-mono text-2xs tracking-wide text-ink-faint uppercase sm:block">
              {category.short}
            </span>
          ) : null}
          <CornerDownLeft
            aria-hidden="true"
            className={cx(
              'size-3.5 shrink-0 text-accent-text',
              active ? 'opacity-100' : 'opacity-0',
            )}
          />
        </div>
      </li>
    );
  }

  return (
    <ul
      ref={listRef}
      id={listId}
      role="listbox"
      aria-label={label}
      className={cx('scrollbar-slim', className)}
    >
      {groups.map((group) => {
        const options = group.items.map((item, offset) => option(item, group.start + offset));
        if (!group.name) return options;
        const headingId = `${listId}-group-${group.start}`;
        return (
          <li key={`group:${group.start}`} role="presentation">
            <div id={headingId} aria-hidden="true" className={ANSWER_GROUP_CLASS}>
              {group.name}
            </div>
            <ul role="group" aria-labelledby={headingId}>
              {options}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}
