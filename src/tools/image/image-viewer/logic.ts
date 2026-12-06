export type Size = { width: number; height: number };
export type Rotation = 0 | 90 | 180 | 270;
/** 'fit' shrinks the picture to the viewer (never enlarging it); a number is a scale, 1 = 100%. */
export type Zoom = 'fit' | number;

export type ViewAction =
  | { type: 'previous' }
  | { type: 'next' }
  | { type: 'first' }
  | { type: 'last' }
  | { type: 'zoom-in' }
  | { type: 'zoom-out' }
  | { type: 'fit' }
  | { type: 'actual' }
  | { type: 'rotate'; by: 90 | -90 }
  | { type: 'flip'; axis: 'h' | 'v' }
  | { type: 'pan'; dx: number; dy: number };

/** Zoom steps, as scales. Wide enough for a whole photo on a phone and single pixels of an icon. */
export const ZOOM_STEPS = [
  0.05, 0.1, 0.125, 0.167, 0.25, 0.333, 0.5, 0.667, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 32,
] as const;
export const MIN_ZOOM = ZOOM_STEPS[0];
export const MAX_ZOOM = ZOOM_STEPS[ZOOM_STEPS.length - 1] ?? 32;

/** The index after moving by `step` through `count` items, wrapping at both ends. */
export function wrapIndex(index: number, step: number, count: number): number {
  if (count <= 0) return 0;
  return (((index + step) % count) + count) % count;
}

/** The picture's size once turned by a quarter turn or three. */
export function turnedSize(size: Size, rotation: Rotation): Size {
  return rotation === 90 || rotation === 270 ? { width: size.height, height: size.width } : size;
}

/** Adds a quarter turn, keeping the result in 0 to 270. */
export function rotate(rotation: Rotation, by: 90 | -90): Rotation {
  return ((rotation + by + 360) % 360) as Rotation;
}

/** The scale that fits `size` inside `box`, at most 1 so small pictures stay sharp. */
export function fitScale(size: Size, box: Size): number {
  if (size.width <= 0 || size.height <= 0 || box.width <= 0 || box.height <= 0) return 1;
  return Math.min(1, box.width / size.width, box.height / size.height);
}

/** The scale shown for a zoom setting. */
export function effectiveScale(zoom: Zoom, size: Size, box: Size): number {
  return zoom === 'fit' ? fitScale(size, box) : zoom;
}

/** The next zoom step in or out from the scale now shown. */
export function stepZoom(scale: number, direction: 1 | -1): number {
  const epsilon = 1e-6;
  if (direction > 0) return ZOOM_STEPS.find((step) => step > scale + epsilon) ?? MAX_ZOOM;
  return [...ZOOM_STEPS].reverse().find((step) => step < scale - epsilon) ?? MIN_ZOOM;
}

/** The scale as a whole percentage, at least 1. */
export function zoomPercent(scale: number): number {
  return Math.max(1, Math.round(scale * 100));
}

/** Sorts files the way a file manager does: by name, with numbers in order (2 before 10). */
export function naturalOrder<T extends { name: string }>(files: readonly T[]): T[] {
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  return [...files].sort((a, b) => collator.compare(a.name, b.name));
}

/** What a key press does in the viewer, or null to let the browser have it. */
export function keyAction(
  key: string,
  modifiers: { shift: boolean; ctrlOrMeta: boolean },
): ViewAction | null {
  if (modifiers.ctrlOrMeta) return null;
  if (modifiers.shift) {
    const pan: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const delta = pan[key];
    if (delta) return { type: 'pan', dx: delta[0], dy: delta[1] };
    if (key === 'R') return { type: 'rotate', by: -90 };
  }
  switch (key) {
    case 'ArrowLeft':
    case 'PageUp':
      return { type: 'previous' };
    case 'ArrowRight':
    case 'PageDown':
    case ' ':
      return modifiers.shift ? null : { type: 'next' };
    case 'Home':
      return { type: 'first' };
    case 'End':
      return { type: 'last' };
    case '+':
    case '=':
      return { type: 'zoom-in' };
    case '-':
    case '_':
      return { type: 'zoom-out' };
    case '0':
      return { type: 'fit' };
    case '1':
      return { type: 'actual' };
    case 'r':
      return { type: 'rotate', by: 90 };
    case 'h':
    case 'H':
      return { type: 'flip', axis: 'h' };
    case 'v':
    case 'V':
      return { type: 'flip', axis: 'v' };
    default:
      return null;
  }
}
