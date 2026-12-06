import { checkStroke, type InkStroke } from './points';

/** A drawing: its strokes, oldest first. */
export type InkDrawing = readonly InkStroke[];

/**
 * A drawing with its undo and redo states. Every step returns a new history
 * and shares the strokes it did not change, so keeping old states costs little.
 */
export type InkHistory = {
  readonly past: readonly InkDrawing[];
  readonly present: InkDrawing;
  readonly future: readonly InkDrawing[];
};

/** Undo steps kept; older ones are forgotten. */
const UNDO_LIMIT = 500;

const EMPTY: InkHistory = Object.freeze({
  past: Object.freeze([]),
  present: Object.freeze([]),
  future: Object.freeze([]),
});

export function emptyHistory(): InkHistory {
  return EMPTY;
}

function commit(history: InkHistory, present: InkDrawing): InkHistory {
  const past = [...history.past, history.present].slice(-UNDO_LIMIT);
  return Object.freeze({
    past: Object.freeze(past),
    present: Object.freeze(present),
    future: Object.freeze([]),
  });
}

/** Adds a finished stroke (a copy of it). An empty stroke changes nothing. */
export function addStroke(history: InkHistory, stroke: InkStroke): InkHistory {
  checkStroke(stroke);
  if (stroke.length === 0) return history;
  const copy = Object.freeze(stroke.map((point) => Object.freeze({ ...point })));
  return commit(history, [...history.present, copy]);
}

/** Removes every stroke, as one step that can be undone. Nothing drawn: nothing changes. */
export function clearDrawing(history: InkHistory): InkHistory {
  if (history.present.length === 0) return history;
  return commit(history, []);
}

export function canUndo(history: InkHistory): boolean {
  return history.past.length > 0;
}

export function canRedo(history: InkHistory): boolean {
  return history.future.length > 0;
}

export function undo(history: InkHistory): InkHistory {
  const previous = history.past[history.past.length - 1];
  if (!previous) return history;
  return Object.freeze({
    past: Object.freeze(history.past.slice(0, -1)),
    present: previous,
    future: Object.freeze([history.present, ...history.future]),
  });
}

export function redo(history: InkHistory): InkHistory {
  const [next, ...rest] = history.future;
  if (!next) return history;
  return Object.freeze({
    past: Object.freeze([...history.past, history.present]),
    present: next,
    future: Object.freeze(rest),
  });
}
