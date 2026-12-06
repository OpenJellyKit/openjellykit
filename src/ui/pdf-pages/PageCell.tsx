'use client';

import { Check, ImageOff, Scissors, Trash2 } from 'lucide-react';
import { memo, useCallback, type CSSProperties } from 'react';
import type { PageEntry } from '@/engines/pdf-pages';
import { cx } from '@/lib/cx';
import { code } from '@/lib/strings';
import type { DeskSource } from './desk';
import type { Thumbnails } from './thumbnails';
import { s } from '@/strings/ui/pdf-pages';

/*
 * Paper stays paper in the dark theme: a sheet is white whatever is around
 * it, so what is printed on it cannot use the theme's ink, which turns light
 * when the desk turns dark. These are the colours of marks on white paper.
 */
const ON_PAPER = {
  faint: code`oklch(0.5 0.02 255)`,
  strike: code`oklch(0.5 0.19 27)`,
  label: code`oklch(0.3 0.02 255)`,
  rim: code`oklch(0.6 0.016 250)`,
} as const;

/*
 * What is printed on a sheet (its file's letter, "Part 2", "Blank") is drawn
 * by the stylesheet from `data-label`. The line under the sheet is the page's
 * label, and the page's name is built to contain it word for word; these are
 * said in the name too, in its own order, and must not count as a second label.
 */
const PRINTED = 'after:content-[attr(data-label)]';

const STRIKE: CSSProperties = {
  background: code`linear-gradient(to top right, transparent calc(50% - 1px), ${ON_PAPER.strike} calc(50% - 1px), ${ON_PAPER.strike} calc(50% + 1px), transparent calc(50% + 1px))`,
};

export type PageCellProps = {
  entry: PageEntry;
  /** The number under the page: its position, or its number in the file where nothing moves. */
  number: number | undefined;
  total: number;
  /** Its number in its own file, when that differs from `number` and is worth showing. */
  was: number | undefined;
  source: DeskSource | undefined;
  /** Several files are open: say which one each page is from. */
  showFile: boolean;
  /** Taps mark pages for deletion, so "selected" means "will be deleted". */
  mark: boolean;
  selected: boolean;
  /** The one cell the Tab key stops at. */
  tabStop: boolean;
  /** Picked up with the keyboard. */
  carried: boolean;
  /** Under the pointer, being dragged. */
  lifted: boolean;
  /** The part that starts at this page, when the list is split here. */
  part: number | undefined;
  failed: boolean;
  thumbnails: Thumbnails;
};

/**
 * One sheet on the desk. It draws nothing itself: the thumbnail renderer
 * fills its canvas when it nears the screen. The sheet's shape comes from the
 * page's size (`--aspect`, set by the renderer; the file's first page until
 * then), and a turn is shown by rotating the canvas, not by drawing it again.
 */
export const PageCell = memo(function PageCell({
  entry,
  number,
  total,
  was,
  source,
  showFile,
  mark,
  selected,
  tabStop,
  carried,
  lifted,
  part,
  failed,
  thumbnails,
}: PageCellProps) {
  const sideways = entry.rotation === 90 || entry.rotation === 270;
  const blank = entry.source === null;
  const sourceId = entry.source;
  const pageIndex = entry.pageIndex;

  const attach = useCallback(
    (cell: HTMLDivElement | null) => {
      if (!cell || sourceId === null) return undefined;
      thumbnails.watch(cell, { source: sourceId, pageIndex });
      return () => thumbnails.unwatch(cell);
    },
    [thumbnails, sourceId, pageIndex],
  );

  const aspect = blank
    ? (entry.blank?.width ?? 612) / (entry.blank?.height ?? 792)
    : (source?.aspect ?? 0.707);

  return (
    <div
      ref={attach}
      role="option"
      aria-selected={selected}
      aria-label={s.pageName({
        number,
        total,
        was,
        file: showFile ? source?.name : undefined,
        letter: showFile ? source?.letter : undefined,
        blank,
        removed: entry.removed,
        rotation: entry.rotation,
        part,
        failed,
        carried,
      })}
      tabIndex={tabStop ? 0 : -1}
      data-page-id={entry.id}
      data-removed={entry.removed || undefined}
      data-sideways={sideways || undefined}
      data-split={part !== undefined || undefined}
      data-carried={carried || undefined}
      style={{ '--fallback-aspect': aspect } as CSSProperties}
      className={cx(
        'group/page relative flex cursor-pointer touch-manipulation flex-col items-center gap-1 rounded-md p-1.5 -outline-offset-2 select-none',
        '[-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none]',
        '[--a:var(--aspect,var(--fallback-aspect))] [--fa:var(--a)] data-sideways:[--fa:calc(1/var(--a))]',
        'data-carried:bg-accent-soft data-carried:outline-2 data-carried:outline-accent data-carried:outline-dashed',
        'data-split:before:absolute data-split:before:inset-y-1 data-split:before:-left-[7px] data-split:before:border-l-2 data-split:before:border-dashed data-split:before:border-accent',
        lifted && 'opacity-30',
      )}
    >
      <div
        data-page-box
        className="[container-type:size] flex aspect-[4/5] w-full items-center justify-center"
      >
        <div
          data-page-frame
          className={cx(
            'relative overflow-hidden rounded-xs bg-white shadow-lift',
            '[aspect-ratio:var(--fa)] [width:min(100cqw,calc(100cqh*var(--fa)))]',
            selected && !mark ? 'ring-[3px] ring-accent' : 'ring-1 ring-line-strong',
            'group-data-removed/page:shadow-none',
          )}
        >
          {blank ? (
            <span
              data-label={s.blankSheet}
              className={cx('absolute inset-0 flex items-center justify-center text-xs', PRINTED)}
              style={{ color: ON_PAPER.faint }}
            />
          ) : (
            <canvas
              aria-hidden="true"
              // No pixels until the page is drawn: a canvas left at its default size would
              // count as holding a picture.
              width={0}
              height={0}
              className="absolute top-1/2 left-1/2 block max-w-none -translate-x-1/2 -translate-y-1/2 opacity-0 group-data-[thumb=ready]/page:opacity-100 group-data-removed/page:group-data-[thumb=ready]/page:opacity-40"
              style={{
                width: sideways ? code`calc(var(--a) * 100%)` : code`100%`,
                height: sideways ? code`calc(100% / var(--a))` : code`100%`,
                rotate: code`${entry.rotation}deg`,
              }}
            />
          )}
          <span
            data-label={s.noPreview}
            className={cx(
              'absolute inset-0 hidden flex-col items-center justify-center gap-1 px-1 text-center text-2xs group-data-[thumb=failed]/page:flex',
              PRINTED,
            )}
            style={{ color: ON_PAPER.faint }}
          >
            <ImageOff aria-hidden="true" className="size-4" />
          </span>
          {entry.removed ? (
            <span aria-hidden="true" className="absolute inset-0" style={STRIKE} />
          ) : null}
          {part !== undefined ? (
            <span
              data-label={s.partStarts(part)}
              className={cx(
                'absolute top-1 left-1 flex h-5 items-center gap-1 rounded-xs px-1 text-2xs font-medium text-white',
                PRINTED,
              )}
              style={{ background: ON_PAPER.label }}
            >
              <Scissors aria-hidden="true" className="size-3" />
            </span>
          ) : null}
          {showFile && source ? (
            <span
              data-label={source.letter}
              className={cx(
                'cat-tint absolute bottom-1 left-1 flex h-5 min-w-5 items-center justify-center rounded-xs px-1 font-mono text-2xs font-semibold',
                PRINTED,
              )}
              style={{ '--hue': source.hue } as CSSProperties}
            />
          ) : null}
          <span
            aria-hidden="true"
            className={cx(
              'absolute top-1 right-1 flex size-5 items-center justify-center rounded-full border',
              selected && !mark && 'border-accent bg-accent text-on-accent',
              selected && mark && 'border-transparent text-white',
              !selected && 'bg-white/90',
            )}
            style={
              selected
                ? mark
                  ? { background: ON_PAPER.strike }
                  : undefined
                : { borderColor: ON_PAPER.rim }
            }
          >
            {selected ? (
              mark ? (
                <Trash2 className="size-3" />
              ) : (
                <Check className="size-3.5" strokeWidth={3} />
              )
            ) : null}
          </span>
        </div>
      </div>
      <span
        aria-hidden="true"
        className={cx(
          'h-4 max-w-full truncate font-mono text-2xs text-ink-soft tabular group-data-removed/page:text-ink-faint',
          mark && 'group-data-removed/page:line-through',
        )}
      >
        {s.caption({ number, was, letter: showFile ? source?.letter : undefined, blank })}
      </span>
    </div>
  );
});
