import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  hasCommandKey,
  isAppleTouchDevice,
  isShortcut,
  likelyHasKeyboard,
  shortcutLabel,
} from './platform';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD_OLD =
  'Mozilla/5.0 (iPad; CPU OS 12_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

function device(userAgent: string, platform: string, maxTouchPoints = 0) {
  vi.stubGlobal('navigator', { userAgent, platform, maxTouchPoints });
}

afterEach(() => vi.unstubAllGlobals());

describe('isAppleTouchDevice', () => {
  it('is true on an iPhone and on an iPad of any age', () => {
    device(IPHONE, 'iPhone', 5);
    expect(isAppleTouchDevice()).toBe(true);
    device(IPAD_OLD, 'iPad', 5);
    expect(isAppleTouchDevice()).toBe(true);
    // An iPad has called itself a Mac since iPadOS 13; its touch screen gives it away.
    device(MAC, 'MacIntel', 5);
    expect(isAppleTouchDevice()).toBe(true);
  });

  it('is false for a desktop browser that only calls itself an iPhone: it has no touch screen', () => {
    device(IPHONE, 'MacIntel', 0);
    expect(isAppleTouchDevice()).toBe(false);
  });

  it('is false on a Mac, an Android phone and a Windows laptop with a touch screen', () => {
    device(MAC, 'MacIntel', 0);
    expect(isAppleTouchDevice()).toBe(false);
    device(ANDROID, 'Linux armv81', 5);
    expect(isAppleTouchDevice()).toBe(false);
    device(WINDOWS, 'Win32', 10);
    expect(isAppleTouchDevice()).toBe(false);
  });

  it('is false where there is no browser', () => {
    vi.stubGlobal('navigator', undefined);
    expect(isAppleTouchDevice()).toBe(false);
    expect(hasCommandKey()).toBe(false);
    expect(likelyHasKeyboard()).toBe(false);
  });
});

describe('shortcutLabel', () => {
  it('names the Command key on Apple devices and Ctrl everywhere else', () => {
    device(MAC, 'MacIntel');
    expect(shortcutLabel('s')).toBe('⌘S');
    expect(shortcutLabel('enter')).toBe('⌘Return');
    device(WINDOWS, 'Win32');
    expect(shortcutLabel('s')).toBe('Ctrl+S');
    expect(shortcutLabel('enter')).toBe('Ctrl+Enter');
    device(ANDROID, 'Linux armv81');
    expect(shortcutLabel('s')).toBe('Ctrl+S');
  });
});

describe('likelyHasKeyboard', () => {
  it('follows the pointer: a mouse comes with keys, a finger does not', () => {
    const asked: string[] = [];
    vi.stubGlobal('window', {
      matchMedia: (query: string) => {
        asked.push(query);
        return { matches: true };
      },
    });
    expect(likelyHasKeyboard()).toBe(true);
    expect(asked).toEqual(['(hover: hover) and (pointer: fine)']);
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    expect(likelyHasKeyboard()).toBe(false);
  });
});

describe('isShortcut', () => {
  const keys = (key: string, held: Partial<Record<'ctrl' | 'meta' | 'alt' | 'shift', true>>) => ({
    key,
    ctrlKey: Boolean(held.ctrl),
    metaKey: Boolean(held.meta),
    altKey: Boolean(held.alt),
    shiftKey: Boolean(held.shift),
  });

  it('takes Ctrl or Command with the key', () => {
    expect(isShortcut(keys('s', { ctrl: true }), 's')).toBe(true);
    expect(isShortcut(keys('S', { meta: true }), 's')).toBe(true);
    expect(isShortcut(keys('Enter', { ctrl: true }), 'enter')).toBe(true);
    expect(isShortcut(keys('Enter', { meta: true }), 'enter')).toBe(true);
  });

  it('leaves the key alone on its own, and with any other modifier', () => {
    expect(isShortcut(keys('s', {}), 's')).toBe(false);
    expect(isShortcut(keys('Enter', {}), 'enter')).toBe(false);
    // Ctrl+Shift+S is "save as" in editors, Ctrl+Alt+S something else again.
    expect(isShortcut(keys('s', { ctrl: true, shift: true }), 's')).toBe(false);
    expect(isShortcut(keys('s', { ctrl: true, alt: true }), 's')).toBe(false);
    expect(isShortcut(keys('d', { ctrl: true }), 's')).toBe(false);
  });
});
