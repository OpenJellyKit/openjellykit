/**
 * What the page can tell about the device it is on (browser). Each answer is
 * worked out from what the browser reports about itself, on the device, and
 * is used only to choose words and which button comes first. Nothing here is
 * stored or sent anywhere.
 */
import { code } from './strings';

type Reported = { userAgent?: string; platform?: string; maxTouchPoints?: number };

function reported(): Reported | null {
  return typeof navigator === 'undefined' ? null : navigator;
}

/**
 * An iPhone, an iPad or an iPod touch: a device that names itself as one, or
 * as a Mac (an iPad does), and has a touch screen. No Mac has one, and a
 * desktop browser only pretending to be an iPhone has none either, which is
 * right: downloads work normally there.
 *
 * It matters because every browser there is Safari's engine, and a plain
 * download of a PDF or a picture opens it in the tab, over the tool, instead
 * of saving it.
 */
export function isAppleTouchDevice(): boolean {
  const device = reported();
  if (!device) return false;
  if ((device.maxTouchPoints ?? 0) < 1) return false;
  if (/iPhone|iPad|iPod/.test(device.userAgent ?? '')) return true;
  return /Mac/.test(device.platform ?? '') && (device.maxTouchPoints ?? 0) > 1;
}

/** A device whose keyboard has a Command key. */
export function hasCommandKey(): boolean {
  const device = reported();
  return device ? /Mac|iPhone|iPad|iPod/.test(device.platform || device.userAgent || '') : false;
}

/**
 * Whether a keyboard is likely to be there: a pointer that hovers and points
 * finely is a mouse or a trackpad, and those come with keys. A page cannot
 * ask about the keyboard itself.
 */
export function likelyHasKeyboard(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

/** The keys of a shortcut as this device's keyboard labels them: "Ctrl+S", "⌘S". */
export function shortcutLabel(key: 'enter' | 's'): string {
  if (hasCommandKey()) return key === 'enter' ? code`⌘Return` : code`⌘S`;
  return key === 'enter' ? code`Ctrl+Enter` : code`Ctrl+S`;
}

type Keys = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

/** Ctrl or Command with one other key, and no other modifier. */
export function isShortcut(event: Keys, key: 'enter' | 's'): boolean {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return false;
  return event.key.toLowerCase() === key;
}
