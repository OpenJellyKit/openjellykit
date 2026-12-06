/**
 * The moves script has to make itself, because where a thing starts is only
 * known when it happens. Loaded on demand through `readyToMove()` and
 * `moves()` in ./motion.ts; nothing else in shared code may call
 * `element.animate` (src/lib/motion.test.ts holds that), so every scripted
 * move asks `motionAllowed()` first.
 */

import { motionAllowed, type Box } from './motion';
import { code } from './strings';

/** Durations in milliseconds: the `--motion-*` time tokens. */
export const DURATION = { instant: 80, quick: 120, short: 180, long: 260, linger: 600 } as const;

/** Easing curves: `--motion-enter`, `--motion-exit` and `--motion-move`. */
export const EASING = {
  enter: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  exit: 'cubic-bezier(0.4, 0, 1, 1)',
  move: 'cubic-bezier(0.4, 0, 0.2, 1)',
} as const;

/** The animations this module started, so a new one can replace the old. */
const running = new WeakMap<Element, Animation>();

function settle(element: Element): void {
  running.get(element)?.cancel();
  running.delete(element);
}

function play(
  element: Element,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions,
): Animation {
  const animation = element.animate(keyframes, options);
  running.set(element, animation);
  const done = () => {
    if (running.get(element) === animation) running.delete(element);
  };
  // A cancelled animation rejects `finished`; that is an interruption, not an error.
  animation.finished.then(done, done);
  return animation;
}

/**
 * Plays an element from a box it was in (or that it should seem to come from)
 * to where it now is. Call it after the layout has changed, with a box from
 * `getBoundingClientRect`. Only `transform` is animated; the layout itself has
 * already happened. Returns null when nothing moved, or when motion is not
 * allowed.
 */
export function playFrom(
  element: Element,
  from: Box,
  options: { duration?: number; resize?: boolean } = {},
): Animation | null {
  if (!motionAllowed() || typeof element.animate !== 'function') return null;
  settle(element);
  const to = element.getBoundingClientRect();
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  const sx = options.resize && to.width > 0 ? from.width / to.width : 1;
  const sy = options.resize && to.height > 0 ? from.height / to.height : 1;
  const moved = Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5;
  const resized = Math.abs(sx - 1) >= 0.01 || Math.abs(sy - 1) >= 0.01;
  if (!moved && !resized) return null;
  return play(
    element,
    [
      { transformOrigin: '0 0', transform: code`translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
      { transformOrigin: '0 0', transform: 'none' },
    ],
    { duration: options.duration ?? DURATION.short, easing: EASING.move },
  );
}

/**
 * Slides an element into its place from `dx`, `dy` away: the distance its
 * layout position has just changed by. A slide still in flight is taken over
 * from where it had got to, so a second change never makes a row jump.
 */
export function slideBy(element: Element, dx: number, dy: number): Animation | null {
  if (!motionAllowed() || typeof element.animate !== 'function') return null;
  let x = dx;
  let y = dy;
  // Only measure when an unfinished slide is still in flight; otherwise layout
  // already gives the exact delta without forcing two synchronous layout reads.
  if (running.has(element)) {
    const withFlight = element.getBoundingClientRect();
    settle(element);
    const atRest = element.getBoundingClientRect();
    x += withFlight.left - atRest.left;
    y += withFlight.top - atRest.top;
  }
  if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5) return null;
  return play(element, [{ transform: code`translate(${x}px, ${y}px)` }, { transform: 'none' }], {
    duration: DURATION.short,
    easing: EASING.move,
  });
}

/**
 * Fades out a copy of something that has just left the page, in the place it
 * was. The copy is inert, hidden from assistive technology and removed when
 * the fade ends; the real element is already gone (or about to be), so nothing
 * waits for this. With `shrink` the copy also draws back a little towards its
 * transform origin, the way a surface closes. It never throws: a copy that
 * cannot be made is simply not shown.
 */
export function fadeAway(node: Element, box: Box, options: { shrink?: boolean } = {}): void {
  if (!motionAllowed() || typeof node.animate !== 'function') return;
  const ghost = node.cloneNode(true) as HTMLElement;
  // The copy is decoration on something that has already happened. Whatever
  // goes wrong in making it, the action that asked for it carries on.
  try {
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('inert', '');
    ghost.setAttribute('data-leaving', '');
    ghost.removeAttribute('id');
    for (const child of ghost.querySelectorAll('[id]')) child.removeAttribute('id');
    // The copy of a dialog must not count as an open one: styles and scripts
    // that look for an open dialog (the page's scroll lock) mean the real thing.
    if (ghost.hasAttribute('open')) {
      ghost.removeAttribute('open');
      ghost.style.display = 'block';
    }
    // A copy of a field is empty; show what was in it. Not a file picker's: its
    // value cannot be set, and trying throws.
    const FIELDS = 'input:not([type="file"]), textarea';
    const typed = node.querySelectorAll<HTMLInputElement>(FIELDS);
    if (typed.length > 0) {
      ghost.querySelectorAll<HTMLInputElement>(FIELDS).forEach((field, index) => {
        field.value = typed[index]?.value ?? '';
      });
    }
    Object.assign(ghost.style, {
      position: 'fixed',
      left: code`${box.left}px`,
      top: code`${box.top}px`,
      width: code`${box.width}px`,
      height: code`${box.height}px`,
      margin: '0',
      boxSizing: 'border-box',
      pointerEvents: 'none',
      listStyle: 'none',
    });
    document.body.append(ghost);
    const remove = () => ghost.remove();
    ghost
      .animate(
        options.shrink
          ? [
              { opacity: 1, transform: 'none' },
              { opacity: 0, transform: 'scale(0.96)' },
            ]
          : [{ opacity: 1 }, { opacity: 0 }],
        { duration: DURATION.quick, easing: EASING.exit, fill: 'forwards' },
      )
      .finished.then(remove, remove);
  } catch {
    ghost.remove();
  }
}

/** Above this many rows a list changes at once: moving hundreds of rows is not smooth. */
const MAX_MOVING_ROWS = 60;

type Row = { node: HTMLElement; box: Box };
type Followed = {
  /** Where the rows were when the list was last looked at, or null when nothing may move. */
  rows: { order: string; at: Map<string, Row> } | null;
  observer?: ResizeObserver;
};

/** The lists being followed. A list that leaves the page takes its entry with it. */
const followed = new WeakMap<HTMLElement, Followed>();

/**
 * A row's box as the layout has it, measured from its list. `offset*` ignores
 * transforms, so a slide in flight does not disturb it; and measuring from the
 * list, not the page, means that something growing above the list (a notice,
 * a line that wraps) moves every row's box by nothing at all.
 */
function layoutBox(list: HTMLElement, row: HTMLElement): Box {
  const inside = row.offsetParent === list;
  return {
    left: row.offsetLeft - (inside ? -list.clientLeft : list.offsetLeft),
    top: row.offsetTop - (inside ? -list.clientTop : list.offsetTop),
    width: row.offsetWidth,
    height: row.offsetHeight,
  };
}

/**
 * Looks at a list after it has rendered (`useListMotion` in src/ui calls it
 * every time): rows that have changed place since the last look slide there,
 * a row that has gone leaves a copy that fades where it was, and where every
 * row now is is noted for the next change. Rows are the list's children that
 * carry `data-row="<stable id>"`.
 */
export function followRows(list: HTMLElement): void {
  let entry = followed.get(list);
  if (!entry) {
    entry = { rows: null };
    followed.set(list, entry);
    // Rows also move with no render at all: a font arrives and a line wraps,
    // a phone is turned, a window is resized. What is remembered is brought up
    // to date whenever the list changes size, so a change that follows is
    // never played from places the rows have since left.
    if (typeof ResizeObserver === 'function') {
      const watching = entry;
      watching.observer = new ResizeObserver(() => {
        if (!list.isConnected) {
          watching.observer?.disconnect();
          followed.delete(list);
          return;
        }
        for (const row of watching.rows?.at.values() ?? []) {
          if (row.node.isConnected) row.box = layoutBox(list, row.node);
        }
      });
      watching.observer.observe(list);
    }
  }
  const rows = [...list.children].filter(
    (child): child is HTMLElement => child instanceof HTMLElement && 'row' in child.dataset,
  );
  if (rows.length === 0 || rows.length > MAX_MOVING_ROWS || !motionAllowed()) {
    entry.rows = null;
    return;
  }
  const order = rows.map((row) => row.dataset.row).join('\n');
  const at = new Map<string, Row>();
  for (const row of rows) at.set(row.dataset.row ?? '', { node: row, box: layoutBox(list, row) });

  const before = entry.rows;
  if (before && before.order !== order) {
    type SlideOp = { kind: 'slide'; node: HTMLElement; dx: number; dy: number };
    type LeaveOp = { kind: 'leave'; was: Row };
    const ops: (SlideOp | LeaveOp)[] = [];
    const inFlight: SlideOp[] = [];
    let hasLeaving = false;
    for (const [id, was] of before.at) {
      const here = at.get(id);
      if (here) {
        const dx = was.box.left - here.box.left;
        const dy = was.box.top - here.box.top;
        const moving = running.has(here.node);
        if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5 || moving) {
          const op: SlideOp = { kind: 'slide', node: here.node, dx, dy };
          ops.push(op);
          if (moving) inFlight.push(op);
        }
      } else {
        hasLeaving = true;
        ops.push({ kind: 'leave', was });
      }
    }
    // Batch all geometry reads before mutating the DOM or starting animations,
    // so appending a leaving copy cannot force a synchronous layout for rows
    // that are still being measured.
    const origin = hasLeaving ? list.getBoundingClientRect() : null;
    const withFlight = inFlight.map((op) => op.node.getBoundingClientRect());
    for (const op of inFlight) settle(op.node);
    const atRest = inFlight.map((op) => op.node.getBoundingClientRect());
    inFlight.forEach((op, index) => {
      op.dx += (withFlight[index]?.left ?? 0) - (atRest[index]?.left ?? 0);
      op.dy += (withFlight[index]?.top ?? 0) - (atRest[index]?.top ?? 0);
    });
    for (const op of ops) {
      if (op.kind === 'slide') {
        if (
          typeof op.node.animate === 'function' &&
          (Math.abs(op.dx) >= 0.5 || Math.abs(op.dy) >= 0.5)
        ) {
          play(
            op.node,
            [{ transform: code`translate(${op.dx}px, ${op.dy}px)` }, { transform: 'none' }],
            { duration: DURATION.short, easing: EASING.move },
          );
        }
      } else if (origin) {
        fadeAway(op.was.node, {
          ...op.was.box,
          left: origin.left + op.was.box.left,
          top: origin.top + op.was.box.top,
        });
      }
    }
  }
  entry.rows = { order, at };
}

/** Stops watching a list that has left the page, disconnecting its ResizeObserver. */
export function unfollowRows(list: HTMLElement): void {
  const entry = followed.get(list);
  entry?.observer?.disconnect();
  followed.delete(list);
}

/**
 * For a set of choices with one highlight (`useSlidingThumb` in src/ui): the
 * highlight of the choice `to` travels from the place of the choice `from`.
 * Choices carry `data-choice="<value>"`, and each holds a `data-thumb`.
 */
export function slideThumb(container: HTMLElement, from: string, to: string): void {
  const find = (value: string) =>
    [...container.querySelectorAll<HTMLElement>('[data-choice]')].find(
      (choice) => choice.dataset.choice === value,
    );
  const origin = find(from)?.getBoundingClientRect();
  const thumb = find(to)?.querySelector<HTMLElement>('[data-thumb]');
  if (origin && thumb) playFrom(thumb, origin, { resize: true });
}
