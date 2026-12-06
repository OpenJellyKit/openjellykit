/**
 * The command palette's keyboard shortcuts, and the hand-over that keeps a
 * shortcut pressed while the page is still starting up from being lost.
 *
 * PaletteMount listens for the shortcuts once React has hydrated and run its
 * effects. On a slow device that can be a noticeable while after the page
 * looks ready, and a keypress in that gap used to vanish. So the boot script
 * in <head> listens from the start and remembers the request; PaletteMount
 * takes it over, stops the early listener and opens the palette if asked.
 *
 * The boot script's text lives in palette-boot-script.ts, which only the
 * server-rendered <head> imports. Kept here, it was bundled into the
 * JavaScript of every page although the browser only ever needs it as HTML.
 */

export type PaletteShortcut = 'toggle' | 'open';

type ShortcutEvent = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'target'>;

/** Whether an event's target is somewhere a person types: a key or a paste there is theirs. */
export function isTyping(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  );
}

/** Ctrl/Cmd+K toggles the palette anywhere; "/" opens it unless the visitor is typing. */
export function paletteShortcut(event: ShortcutEvent): PaletteShortcut | null {
  if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
    return 'toggle';
  }
  if (event.key === '/' && !event.metaKey && !event.ctrlKey && !isTyping(event.target)) {
    return 'open';
  }
  return null;
}

/**
 * Ctrl/Cmd+O opens the site's file picker, unless the visitor is typing. The
 * browser's own action for that key opens a file in place of the page, which
 * on a site of file tools is never what was meant.
 */
export function isOpenFileShortcut(
  event: ShortcutEvent & Pick<KeyboardEvent, 'shiftKey'>,
): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === 'o' &&
    !isTyping(event.target)
  );
}

/** The window property the boot script and PaletteMount share. */
export const EARLY = '__earlyPalette';

type EarlyPalette = { requested: boolean; typed?: string; stop: () => void };

/**
 * Stops the boot script's listener and reports whether a shortcut asked for the
 * palette before the app was listening, and the visitor has not since cancelled
 * it with Escape or moved into a field, with what they typed after asking (the
 * palette's field opens with it). Call it right after the app's own listener is
 * attached, so no keypress falls between the two.
 */
export function takeEarlyPalette(): { open: boolean; typed: string } {
  const host = window as unknown as Record<string, EarlyPalette | undefined>;
  const early = host[EARLY];
  if (!early) return { open: false, typed: '' };
  host[EARLY] = undefined;
  early.stop();
  const open = early.requested;
  return { open, typed: open && typeof early.typed === 'string' ? early.typed : '' };
}

/** `takeEarlyPalette`, for whether the palette was asked for alone. */
export function takeEarlyPaletteRequest(): boolean {
  return takeEarlyPalette().open;
}
