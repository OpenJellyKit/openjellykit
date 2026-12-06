'use client';

/** Open/closed state of the command palette, shared without a provider. */
let open = false;
let returnFocus = true;
let origin: Element | null = null;
let leave: ((returnsFocus: boolean) => void) | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export const paletteStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  get: () => open,
  getServerSnapshot: () => false,
};

/**
 * Opens the palette. Pass the control it was called from and the palette
 * grows from there; opened from the keyboard, it grows from its own top edge.
 */
export function openPalette(from?: Element): void {
  if (!open) {
    origin = from ?? null;
    open = true;
    emit();
  }
}

/** The control the palette was last opened from, if it was opened from one. */
export function paletteOrigin(): Element | null {
  return origin;
}

/**
 * Asks to be told just before the palette closes, while its window is still
 * open, and whether focus will go back to the opener. The results panel uses
 * it to leave a fading copy of the window behind (CommandPalette.tsx); it
 * lives there, in code that is only fetched once the palette has been opened.
 */
export function onPaletteLeave(callback: ((returnsFocus: boolean) => void) | null): void {
  leave = callback;
}

/**
 * Closes the palette. Focus goes back to what opened it, unless the visitor
 * chose a result (`returnFocus: false`): the page they are taken to then
 * decides where focus goes.
 */
export function closePalette(options: { returnFocus?: boolean } = {}): void {
  if (open) {
    returnFocus = options.returnFocus ?? true;
    leave?.(returnFocus);
    origin = null;
    open = false;
    emit();
  }
}

/** Whether the last closing asked for focus to go back to the opener. */
export function paletteReturnsFocus(): boolean {
  return returnFocus;
}
