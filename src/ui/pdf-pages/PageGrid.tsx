'use client';

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  moveBefore,
  positions,
  removeEntries,
  selectAll,
  selectNone,
  selectRangeTo,
  selectedPages,
  toggleRemoved,
  toggleSelected,
  turnEntries,
  type PageEntry,
  type PageList,
} from '@/engines/pdf-pages';
import { cx } from '@/lib/cx';
import { code } from '@/lib/strings';
import type { PageDesk } from './desk';
import {
  edgeScroll,
  edgeStep,
  headsForEdge,
  insertionAt,
  isStepKey,
  markerAt,
  stepFocus,
  stepInsertion,
  type GridGeometry,
} from './layout';
import { PageCell } from './PageCell';
import { createThumbnails } from './thumbnails';
import { s } from '@/strings/ui/pdf-pages';

/** What the grid lets a person do. Everything is off unless asked for. */
export type PageFeatures = {
  /**
   * What a tap, a click or Space does. `select` (the default) selects pages
   * for the actions in the toolbar. `mark` marks a page for deletion at once,
   * and pages keep the numbers they have in the file; it is for a view where
   * nothing moves, so it cannot be combined with `reorder`.
   */
  tap?: 'select' | 'mark';
  /** Drag pages, or pick them up with the keyboard, to reorder them. */
  reorder?: boolean;
  rotate?: boolean;
  remove?: boolean;
  duplicate?: boolean;
  /** Add blank pages. */
  blank?: boolean;
  /** Mark where the list is split into several files. */
  split?: boolean;
  /** Take more than one file, and say which file each page is from. */
  manyFiles?: boolean;
};

export type GridSize = 'sm' | 'md' | 'lg';

export type PageGridProps = {
  desk: PageDesk;
  features: PageFeatures;
  /** Thumbnail size on screens wide enough to choose. Phones always show two columns. */
  size?: GridSize;
  /** Leave deleted pages out instead of showing them struck through. */
  hideRemoved?: boolean;
  /** Says what just happened to people who cannot see it: wire it to a live region. */
  announce: (message: string) => void;
};

const CELL_WIDTH: Record<GridSize, string> = {
  sm: 'sm:[--cell:112px]',
  md: 'sm:[--cell:156px]',
  lg: 'sm:[--cell:216px]',
};

/** How long a finger rests on a page before it lifts. Shorter, and scrolling would lift pages. */
const LONG_PRESS_MS = 350;
/** How far a mouse or pen travels before a press becomes a drag. */
const DRAG_START_PX = 6;
/** How far a finger may wander during a long press and still lift the page. */
const TOUCH_SLOP_PX = 10;

type Press = {
  id: string;
  pointerId: number;
  touch: boolean;
  x: number;
  y: number;
  timer: number | undefined;
  /** Set once the page has lifted. */
  drag: Drag | null;
};

type Drag = {
  ids: string[];
  ghost: HTMLElement;
  grabX: number;
  grabY: number;
  /** Where the pointer was when the page lifted: the screen scrolls only once it has left there. */
  liftedAt: number;
  index: number;
  frame: number;
  shifted: HTMLElement[];
};

function reducedMotion(): boolean {
  return (
    document.documentElement.dataset.motion === 'reduce' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * The grid of page thumbnails: a listbox whose options are pages. It selects,
 * reorders by dragging (mouse, pen, or a long press with a finger) and by
 * keyboard, and shows deleted pages as ghosts. What it changes goes through
 * the desk, so every change can be undone.
 */
export function PageGrid({
  desk,
  features,
  size = 'md',
  hideRemoved = false,
  announce,
}: PageGridProps) {
  const { list } = desk;
  const mark = features.tap === 'mark';
  const reorder = features.reorder === true && !mark;
  const scope = hideRemoved ? 'live' : 'all';
  const helpId = useId();

  const rootRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  const quietClick = useRef(false);
  const refocus = useRef(false);
  /** Where a Shift-click range starts from in mark mode. */
  const markAnchor = useRef<string | null>(null);

  const [focusId, setFocusId] = useState<string | null>(null);
  const [carry, setCarry] = useState<{ ids: string[]; origin: PageList } | null>(null);
  const [lifted, setLifted] = useState<ReadonlySet<string> | null>(null);
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());

  // `desk.reader` is the same function for the life of the desk. Failures are gathered for a
  // frame before they are shown: when a browser runs out of canvas memory a whole screen of
  // pages fails at once, and each would otherwise redraw the grid by itself.
  const [thumbnails] = useState(() => {
    const pending = new Set<string>();
    return createThumbnails({
      reader: desk.reader,
      onFailure: (cell) => {
        const id = cell.dataset.pageId;
        if (!id) return;
        if (pending.size === 0) {
          requestAnimationFrame(() => {
            const ids = [...pending];
            pending.clear();
            setFailed((current) => new Set([...current, ...ids]));
          });
        }
        pending.add(id);
      },
    });
  });
  useEffect(() => () => thumbnails.destroy(), [thumbnails]);
  // Thumbnails are drawn for the size they are shown at.
  const drawnSize = useRef(size);
  useEffect(() => {
    if (drawnSize.current === size) return;
    drawnSize.current = size;
    thumbnails.refresh();
  }, [size, thumbnails]);

  const visible = useMemo(
    () => (hideRemoved ? list.pages.filter((page) => !page.removed) : list.pages),
    [list.pages, hideRemoved],
  );
  const position = useMemo(() => positions(list), [list]);
  const liveCount = position.size;
  const sourceById = useMemo(
    () => new Map(desk.sources.map((source) => [source.id, source] as const)),
    [desk.sources],
  );
  const parts = useMemo(() => {
    const starts = new Map<string, number>();
    let part = 0;
    for (const page of list.pages) {
      if (page.removed) continue;
      if (part === 0) part = 1;
      else if (page.splitBefore) {
        part += 1;
        starts.set(page.id, part);
      }
    }
    return starts;
  }, [list.pages]);
  const showFile = features.manyFiles === true && desk.sources.length > 1;
  const carried = useMemo(() => new Set(carry?.ids), [carry]);

  const focused = visible.some((page) => page.id === focusId) ? focusId : (visible[0]?.id ?? null);

  const cellOf = useCallback(
    (id: string | null): HTMLElement | null =>
      id === null
        ? null
        : (gridRef.current?.querySelector<HTMLElement>(`[data-page-id="${id}"]`) ?? null),
    [],
  );

  // Keeps the focus on the page it was on when React moves its element.
  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    const cell = cellOf(focused);
    if (!cell) return;
    cell.focus({ preventScroll: true });
    cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  const focusOn = useCallback((id: string | null) => {
    setFocusId(id);
    refocus.current = true;
  }, []);

  const measure = useCallback((count: number): GridGeometry | null => {
    const grid = gridRef.current;
    const first = grid?.querySelector<HTMLElement>('[data-page-id]');
    if (!grid || !first) return null;
    const style = getComputedStyle(grid);
    const rect = grid.getBoundingClientRect();
    return {
      left: rect.left + (Number.parseFloat(style.paddingLeft) || 0),
      top: rect.top + (Number.parseFloat(style.paddingTop) || 0),
      cellWidth: first.offsetWidth,
      cellHeight: first.offsetHeight,
      columnGap: Number.parseFloat(style.columnGap) || 0,
      rowGap: Number.parseFloat(style.rowGap) || 0,
      columns: style.gridTemplateColumns.split(' ').filter(Boolean).length || 1,
      count,
    };
  }, []);

  /* ---------------------------------------------------------------------- */
  /* What a tap does                                                         */
  /* ---------------------------------------------------------------------- */

  const idsBetween = useCallback(
    (from: string | null, to: string): string[] => {
      const end = visible.findIndex((page) => page.id === to);
      const start = visible.findIndex((page) => page.id === from);
      if (end < 0) return [];
      if (start < 0) return [to];
      return visible.slice(Math.min(start, end), Math.max(start, end) + 1).map((page) => page.id);
    },
    [visible],
  );

  const tap = useCallback(
    (id: string, extend: boolean) => {
      if (mark) {
        if (extend && markAnchor.current !== null) {
          const range = idsBetween(markAnchor.current, id);
          desk.apply((current) => removeEntries(current, range));
          announce(s.deletedCount(range.length));
          return;
        }
        markAnchor.current = id;
        const wasRemoved = list.pages.find((page) => page.id === id)?.removed === true;
        desk.apply((current) => toggleRemoved(current, [id]));
        announce(wasRemoved ? s.restoredCount(1) : s.deletedCount(1));
        return;
      }
      desk.apply((current) =>
        extend
          ? selectRangeTo({ ...current, anchor: current.anchor ?? focused }, id, scope)
          : toggleSelected(current, id),
      );
    },
    [mark, desk, announce, idsBetween, list.pages, focused, scope],
  );

  /** The pages an action from the keyboard applies to: the selection, or the focused page. */
  const targets = useCallback((): PageEntry[] => {
    const chosen = selectedPages(list, scope);
    if (chosen.length > 0 && !mark) return chosen;
    const page = visible.find((entry) => entry.id === focused);
    return page ? [page] : [];
  }, [list, scope, mark, visible, focused]);

  /* ---------------------------------------------------------------------- */
  /* Moving with the keyboard                                                */
  /* ---------------------------------------------------------------------- */

  const span = useCallback((next: PageList, ids: readonly string[]) => {
    const where = positions(next);
    const taken = ids.map((id) => where.get(id)).filter((at) => at !== undefined);
    return { first: Math.min(...taken), last: Math.max(...taken), total: where.size };
  }, []);

  const pickUp = useCallback(() => {
    const chosen = targets().filter((page) => !page.removed);
    const anchor = chosen.find((page) => page.id === focused) ?? chosen[0];
    if (!anchor) {
      announce(s.cannotMoveDeleted);
      return;
    }
    const ids = chosen.map((page) => page.id);
    // Pages picked up from different places travel as one block, from where the focus is.
    desk.nudge((current) => moveBefore(current, ids, anchor.id));
    setCarry({ ids, origin: list });
    focusOn(anchor.id);
    announce(s.pickedUp(ids.length));
  }, [targets, focused, desk, list, focusOn, announce]);

  const settle = useCallback(
    (how: 'drop' | 'cancel') => {
      if (!carry) return;
      if (how === 'cancel') {
        desk.nudge(() => carry.origin);
        announce(s.moveCancelled);
      } else {
        desk.settle(carry.origin);
        const at = span(list, carry.ids);
        announce(s.dropped(at.first, at.last, at.total));
      }
      setCarry(null);
      refocus.current = true;
    },
    [carry, desk, announce, span, list],
  );

  /* ---------------------------------------------------------------------- */
  /* Keyboard                                                                */
  /* ---------------------------------------------------------------------- */

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.altKey) return;
    const command = event.ctrlKey || event.metaKey;
    const index = visible.findIndex((page) => page.id === focused);
    if (index < 0) return;
    const geometry = measure(visible.length);
    const columns = geometry?.columns ?? 1;

    if (isStepKey(event.key)) {
      event.preventDefault();
      if (carry) {
        const rest = visible.filter((page) => !carried.has(page.id));
        const firstCarried = visible.findIndex((page) => carried.has(page.id));
        const at = visible
          .slice(0, Math.max(0, firstCarried))
          .filter((page) => !carried.has(page.id)).length;
        const to = stepInsertion(at, event.key, columns, rest.length);
        const next = moveBefore(list, carry.ids, rest[to]?.id ?? null);
        desk.nudge(() => next);
        refocus.current = true;
        const where = span(next, carry.ids);
        announce(s.movedTo(where.first, where.last, where.total));
        return;
      }
      const target = visible[stepFocus(index, event.key, columns, visible.length, command)];
      if (!target) return;
      focusOn(target.id);
      if (event.shiftKey && !mark) {
        desk.apply((current) =>
          selectRangeTo({ ...current, anchor: current.anchor ?? focused }, target.id, scope),
        );
      }
      return;
    }

    if (command) {
      // A move in progress is not a step yet: undo would take back the step before it and
      // leave these pages in the air. Undo, or redo, puts them back where they were instead.
      if (carry && ['z', 'y'].includes(event.key.toLowerCase())) {
        event.preventDefault();
        settle('cancel');
        return;
      }
      if (event.key.toLowerCase() === 'a') {
        // In mark mode "all" would mean deleting every page, so the key does nothing there.
        event.preventDefault();
        if (mark) return;
        desk.apply((current) => selectAll(current, scope));
        announce(s.selectedCount(visible.length));
      }
      return;
    }

    switch (event.key) {
      case ' ':
        event.preventDefault();
        if (carry) settle('drop');
        else if (focused) tap(focused, event.shiftKey);
        return;
      case 'Enter':
      case 'm':
      case 'M':
        if (event.key !== 'Enter' && !reorder) return;
        event.preventDefault();
        if (carry) settle('drop');
        else if (reorder) pickUp();
        else if (focused) tap(focused, event.shiftKey);
        return;
      case 'Escape':
        if (carry) {
          event.preventDefault();
          settle('cancel');
        } else if (!mark && list.selected.size > 0) {
          event.preventDefault();
          desk.apply(selectNone);
          announce(s.selectionCleared);
        }
        return;
      case 'Delete':
      case 'Backspace': {
        if (!features.remove || carry) return;
        event.preventDefault();
        const pages = targets();
        const ids = pages.map((page) => page.id);
        const restoring = pages.every((page) => page.removed);
        if (hideRemoved && !restoring) {
          // The focused page is about to leave the grid: move on to its neighbour.
          const gone = new Set(ids);
          const after = visible.slice(index + 1).find((page) => !gone.has(page.id));
          const before = visible.slice(0, index).findLast((page) => !gone.has(page.id));
          focusOn((after ?? before)?.id ?? null);
        }
        desk.apply((current) => toggleRemoved(current, ids));
        announce(restoring ? s.restoredCount(ids.length) : s.deletedCount(ids.length));
        return;
      }
      case 'r':
      case 'R': {
        if (!features.rotate || carry) return;
        event.preventDefault();
        const ids = targets().map((page) => page.id);
        desk.apply((current) => turnEntries(current, ids, event.shiftKey ? -90 : 90));
        announce(s.turnedCount(ids.length, !event.shiftKey));
        return;
      }
      default:
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Dragging                                                                */
  /* ---------------------------------------------------------------------- */

  const clearShift = (drag: Drag): void => {
    for (const cell of drag.shifted) cell.style.translate = '';
    drag.shifted = [];
  };

  const place = useCallback(
    (current: Press, x: number, y: number) => {
      const drag = current.drag;
      const geometry = measure(visible.length);
      const marker = markerRef.current;
      const root = rootRef.current;
      if (!drag || !geometry || !marker || !root) return;
      drag.ghost.style.translate = code`${x - drag.grabX}px ${y - drag.grabY}px`;
      const insertion = insertionAt(x, y, geometry);
      drag.index = insertion.index;
      const at = markerAt(insertion, geometry);
      const frame = root.getBoundingClientRect();
      marker.style.display = 'block';
      marker.style.translate = code`${at.x - frame.left - 2}px ${at.y - frame.top}px`;
      marker.style.height = code`${at.height}px`;
      // The two neighbours lean away from the marker to make room, unless motion is unwelcome.
      clearShift(drag);
      if (reducedMotion()) return;
      const lean = (page: PageEntry | undefined, by: number, sameRow: boolean): void => {
        const cell = page && sameRow ? cellOf(page.id) : null;
        if (!cell) return;
        cell.style.translate = code`${by}px 0`;
        drag.shifted.push(cell);
      };
      lean(visible[insertion.index - 1], -5, insertion.column > 0);
      lean(visible[insertion.index], 5, insertion.column < geometry.columns);
    },
    [measure, visible, cellOf],
  );

  const endDrag = useCallback(
    (current: Press, drop: boolean) => {
      const drag = current.drag;
      window.clearTimeout(current.timer);
      press.current = null;
      if (!drag) return;
      cancelAnimationFrame(drag.frame);
      clearShift(drag);
      drag.ghost.remove();
      if (markerRef.current) markerRef.current.style.display = 'none';
      setLifted(null);
      // The click that follows a drag is not a tap on the page.
      quietClick.current = true;
      window.setTimeout(() => {
        quietClick.current = false;
      }, 80);
      if (!drop) return;
      const before = visible[drag.index]?.id ?? null;
      desk.apply((pages) => moveBefore(pages, drag.ids, before));
      focusOn(current.id);
    },
    [visible, desk, focusOn],
  );

  const lift = useCallback(
    (current: Press) => {
      const cell = cellOf(current.id);
      const frame = cell?.querySelector<HTMLElement>('[data-page-frame]');
      const page = visible.find((entry) => entry.id === current.id);
      if (!cell || !frame || !page) return;
      // Dragging one of several selected pages takes the others along; deleted ones stay.
      const together = list.selected.has(current.id)
        ? selectedPages(list, 'live').map((entry) => entry.id)
        : [current.id];
      const rect = frame.getBoundingClientRect();
      const ghost = frame.cloneNode(true) as HTMLElement;
      // The copy leaves the cell, so everything it took from the cell is given to it outright.
      ghost.setAttribute('aria-hidden', 'true');
      ghost.className =
        'pointer-events-none fixed top-0 left-0 z-50 overflow-hidden rounded-xs bg-white shadow-pop ring-1 ring-line-strong';
      ghost.style.width = code`${rect.width}px`;
      ghost.style.height = code`${rect.height}px`;
      ghost.style.setProperty('--a', getComputedStyle(cell).getPropertyValue('--a'));
      if (!reducedMotion()) ghost.style.scale = code`1.04`;
      const drawn = frame.querySelector('canvas');
      const copy = ghost.querySelector('canvas');
      if (drawn && copy && drawn.width > 0 && drawn.height > 0) {
        copy.width = drawn.width;
        copy.height = drawn.height;
        copy.getContext('2d')?.drawImage(drawn, 0, 0);
        copy.style.opacity = '1';
      }
      if (together.length > 1) {
        const badge = document.createElement('span');
        badge.className =
          'absolute inset-x-0 bottom-1 mx-auto w-fit rounded-full bg-accent px-2 py-0.5 text-2xs font-medium text-on-accent';
        badge.textContent = s.carrying(together.length);
        ghost.append(badge);
      }
      document.body.append(ghost);
      current.drag = {
        ids: together,
        ghost,
        grabX: current.x - rect.left,
        grabY: current.y - rect.top,
        liftedAt: current.y,
        index: 0,
        frame: 0,
        shifted: [],
      };
      setLifted(new Set(together));
      if (current.touch) navigator.vibrate?.(8);
      place(current, current.x, current.y);
      // Near the top or bottom of the screen the page scrolls under the pointer
      // at a steady pixel-per-second rate regardless of display refresh rate or
      // slow software-rendered frames (edgeScroll returns pixels per 60 Hz frame).
      const coarse = window.matchMedia('(pointer: coarse)').matches;
      let lastFrame: number | null = null;
      const scroll = (now: number): void => {
        const active = press.current;
        if (!active?.drag) return;
        const elapsed = lastFrame === null ? 1000 / 60 : now - lastFrame;
        lastFrame = now;
        const by = edgeScroll(active.y, window.innerHeight, 56, coarse ? 110 : 72);
        if (headsForEdge(by, active.y, active.drag.liftedAt)) {
          window.scrollBy(0, edgeStep(by, elapsed));
          place(active, active.x, active.y);
        }
        active.drag.frame = requestAnimationFrame(scroll);
      };
      current.drag.frame = requestAnimationFrame(scroll);
    },
    [cellOf, visible, list, place],
  );

  // The listeners live on the window for as long as a press does, so a drag
  // keeps going when the pointer leaves the grid.
  const live = useRef({ lift, place, endDrag, settle, carrying: carry !== null });
  useEffect(() => {
    live.current = { lift, place, endDrag, settle, carrying: carry !== null };
  });

  useEffect(() => {
    const move = (event: PointerEvent): void => {
      const current = press.current;
      if (!current || event.pointerId !== current.pointerId) return;
      const far = Math.hypot(event.clientX - current.x, event.clientY - current.y);
      if (current.drag) {
        current.x = event.clientX;
        current.y = event.clientY;
        live.current.place(current, current.x, current.y);
        return;
      }
      if (current.touch) {
        // The finger moved before the page lifted: that is a scroll.
        if (far > TOUCH_SLOP_PX) {
          window.clearTimeout(current.timer);
          press.current = null;
        }
        return;
      }
      if (far > DRAG_START_PX) {
        current.x = event.clientX;
        current.y = event.clientY;
        live.current.lift(current);
      }
    };
    const up = (event: PointerEvent): void => {
      const current = press.current;
      if (current && event.pointerId === current.pointerId) live.current.endDrag(current, true);
    };
    const cancel = (event: PointerEvent): void => {
      const current = press.current;
      if (current && event.pointerId === current.pointerId) live.current.endDrag(current, false);
    };
    const key = (event: KeyboardEvent): void => {
      const current = press.current;
      if (event.key !== 'Escape' || !current?.drag) return;
      event.preventDefault();
      live.current.endDrag(current, false);
    };
    // Once a page has lifted under a finger, the finger moves the page, not the screen.
    const touch = (event: TouchEvent): void => {
      if (press.current?.drag && event.cancelable) event.preventDefault();
    };
    const menu = (event: Event): void => {
      if (press.current?.touch) event.preventDefault();
    };
    const grid = gridRef.current;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
    grid?.addEventListener('touchmove', touch, { passive: false });
    grid?.addEventListener('contextmenu', menu);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      grid?.removeEventListener('touchmove', touch);
      grid?.removeEventListener('contextmenu', menu);
      const current = press.current;
      if (current) live.current.endDrag(current, false);
    };
  }, []);

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!reorder || !event.isPrimary || event.button !== 0 || press.current) return;
    const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-page-id]');
    const id = cell?.dataset.pageId;
    const page = visible.find((entry) => entry.id === id);
    // A deleted page has no place to be moved to.
    if (!id || !page || page.removed) return;
    if (carry) settle('drop');
    const current: Press = {
      id,
      pointerId: event.pointerId,
      touch: event.pointerType === 'touch',
      x: event.clientX,
      y: event.clientY,
      timer: undefined,
      drag: null,
    };
    if (current.touch) {
      current.timer = window.setTimeout(() => {
        if (press.current === current) lift(current);
      }, LONG_PRESS_MS);
    }
    press.current = current;
  }

  function onClick(event: ReactMouseEvent<HTMLDivElement>) {
    if (quietClick.current) {
      quietClick.current = false;
      return;
    }
    const id = (event.target as HTMLElement).closest<HTMLElement>('[data-page-id]')?.dataset.pageId;
    if (!id) return;
    if (carry) settle('drop');
    setFocusId(id);
    tap(id, event.shiftKey);
  }

  const total = mark ? list.pages.length : liveCount;

  return (
    <div ref={rootRef} className="relative" hidden={visible.length === 0}>
      <p id={helpId} className="sr-only">
        {s.keyboardHelp({
          mark,
          reorder,
          remove: features.remove === true,
          rotate: features.rotate === true,
        })}
      </p>
      <div
        ref={gridRef}
        role="listbox"
        aria-multiselectable="true"
        aria-label={mark ? s.gridLabelMark : s.gridLabel}
        aria-describedby={helpId}
        data-page-grid
        data-dragging={lifted ? '' : undefined}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onClick={onClick}
        onFocus={(event) => {
          const id = (event.target as HTMLElement).closest<HTMLElement>('[data-page-id]')?.dataset
            .pageId;
          if (id) setFocusId(id);
        }}
        onBlur={(event) => {
          if (!carry) return;
          const grid = event.currentTarget;
          // Moving a page moves its element, which can drop the focus for a moment.
          // Only a focus that has really gone elsewhere puts the pages down.
          window.setTimeout(() => {
            if (live.current.carrying && !grid.contains(document.activeElement)) {
              live.current.settle('drop');
            }
          }, 0);
        }}
        className={cx(
          'grid grid-cols-2 gap-3 p-3 sm:grid-cols-[repeat(auto-fill,minmax(var(--cell),1fr))]',
          'data-dragging:cursor-grabbing motion-safe:*:transition-[translate] motion-safe:*:duration-(--motion-instant)',
          CELL_WIDTH[size],
        )}
      >
        {visible.map((entry) => {
          const source = entry.source === null ? undefined : sourceById.get(entry.source);
          const at = position.get(entry.id);
          const own = entry.source === null ? undefined : entry.pageIndex + 1;
          return (
            <PageCell
              key={entry.id}
              entry={entry}
              number={mark ? own : at}
              total={total}
              was={mark || own === undefined || (!showFile && own === at) ? undefined : own}
              source={source}
              showFile={showFile}
              mark={mark}
              selected={mark ? entry.removed : list.selected.has(entry.id)}
              tabStop={entry.id === focused}
              carried={carried.has(entry.id)}
              lifted={lifted?.has(entry.id) === true}
              part={parts.get(entry.id)}
              failed={failed.has(entry.id)}
              thumbnails={thumbnails}
            />
          );
        })}
      </div>
      <div
        ref={markerRef}
        aria-hidden="true"
        data-drop-marker
        className="pointer-events-none absolute top-0 left-0 z-10 hidden w-1 rounded-full bg-accent"
      />
    </div>
  );
}
