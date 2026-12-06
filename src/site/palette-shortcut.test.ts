// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { earlyPaletteScript } from './palette-boot-script';
import { paletteShortcut, takeEarlyPalette, takeEarlyPaletteRequest } from './palette-shortcut';

function key(init: KeyboardEventInit, target: EventTarget | null = document.body) {
  const event = new KeyboardEvent('keydown', init);
  return {
    key: event.key,
    metaKey: event.metaKey,
    ctrlKey: event.ctrlKey,
    altKey: event.altKey,
    target,
  };
}

describe('paletteShortcut', () => {
  it('toggles on Ctrl+K and Cmd+K, in either case', () => {
    expect(paletteShortcut(key({ key: 'k', ctrlKey: true }))).toBe('toggle');
    expect(paletteShortcut(key({ key: 'k', metaKey: true }))).toBe('toggle');
    expect(paletteShortcut(key({ key: 'K', ctrlKey: true }))).toBe('toggle');
  });

  it('leaves Ctrl+Alt+K and a bare K alone', () => {
    expect(paletteShortcut(key({ key: 'k', ctrlKey: true, altKey: true }))).toBeNull();
    expect(paletteShortcut(key({ key: 'k' }))).toBeNull();
  });

  it('opens on slash outside a field', () => {
    expect(paletteShortcut(key({ key: '/' }))).toBe('open');
    expect(paletteShortcut(key({ key: '/' }, null))).toBe('open');
  });

  it('does not take slash from someone typing', () => {
    for (const tag of ['input', 'textarea', 'select']) {
      expect(paletteShortcut(key({ key: '/' }, document.createElement(tag)))).toBeNull();
    }
    const editable = document.createElement('div');
    // jsdom does not derive isContentEditable from the attribute.
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    expect(paletteShortcut(key({ key: '/' }, editable))).toBeNull();
  });

  it('still toggles on Ctrl+K inside a field', () => {
    const input = document.createElement('input');
    expect(paletteShortcut(key({ key: 'k', ctrlKey: true }, input))).toBe('toggle');
  });

  it('ignores slash with a modifier', () => {
    expect(paletteShortcut(key({ key: '/', ctrlKey: true }))).toBeNull();
    expect(paletteShortcut(key({ key: '/', metaKey: true }))).toBeNull();
  });
});

describe('takeEarlyPaletteRequest', () => {
  const host = window as unknown as Record<string, unknown>;
  afterEach(() => {
    host.__earlyPalette = undefined;
  });

  it('reports nothing when the boot script did not run', () => {
    expect(takeEarlyPaletteRequest()).toBe(false);
  });

  it('hands over a pending request once, and stops the early listener', () => {
    let stopped = 0;
    host.__earlyPalette = { requested: true, stop: () => (stopped += 1) };
    expect(takeEarlyPaletteRequest()).toBe(true);
    expect(stopped).toBe(1);
    expect(takeEarlyPaletteRequest()).toBe(false);
    expect(stopped).toBe(1);
  });

  it('stops the early listener even when nothing was asked for', () => {
    let stopped = 0;
    host.__earlyPalette = { requested: false, stop: () => (stopped += 1) };
    expect(takeEarlyPaletteRequest()).toBe(false);
    expect(stopped).toBe(1);
  });
});

describe('the boot script and the hand-over', () => {
  const host = window as unknown as Record<string, unknown>;
  afterEach(() => {
    takeEarlyPaletteRequest();
    (document.activeElement as HTMLElement | null)?.blur();
    document.body.replaceChildren();
  });

  function boot() {
    // jsdom runs inline scripts, as the browser runs the one in <head>, but in
    // its own global; a property on the document carries the state across.
    const script = document.createElement('script');
    script.textContent = `${earlyPaletteScript}\ndocument.__early = window.__earlyPalette;`;
    document.head.append(script);
    script.remove();
    const carrier = document as unknown as Record<string, unknown>;
    expect(carrier.__early).toBeDefined();
    host.__earlyPalette = carrier.__early;
    carrier.__early = undefined;
  }

  function press(init: KeyboardEventInit, target: EventTarget = document.body) {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));
  }

  function field() {
    const input = document.createElement('input');
    document.body.append(input);
    return input;
  }

  it('hands over an early slash', () => {
    boot();
    press({ key: '/' });
    expect(takeEarlyPaletteRequest()).toBe(true);
  });

  it('drops an early slash cancelled with Escape', () => {
    boot();
    press({ key: '/' });
    press({ key: 'Escape' });
    expect(takeEarlyPaletteRequest()).toBe(false);
  });

  it('drops an early slash once the visitor moves into a field', () => {
    boot();
    press({ key: '/' });
    const input = field();
    input.focus();
    input.blur();
    expect(takeEarlyPaletteRequest()).toBe(false);
  });

  it('keeps an early Ctrl+K pressed from inside a field', () => {
    boot();
    const input = field();
    input.focus();
    press({ key: 'k', ctrlKey: true }, input);
    expect(takeEarlyPaletteRequest()).toBe(true);
  });

  it('keeps a request when a button takes focus', () => {
    boot();
    press({ key: '/' });
    const button = document.createElement('button');
    document.body.append(button);
    button.focus();
    expect(takeEarlyPaletteRequest()).toBe(true);
  });

  it('keeps what is typed after an early shortcut, for the field', () => {
    boot();
    press({ key: '/' });
    for (const key of ['p', 'd', 'x', 'Backspace', 'f', ' ', '/', 'Shift', 'Process'])
      press({ key });
    expect(takeEarlyPalette()).toEqual({ open: true, typed: 'pdf /' });
  });

  it('types nothing into the field while the palette is not asked for', () => {
    boot();
    press({ key: 'a' });
    press({ key: 'k', ctrlKey: true });
    press({ key: 'b', ctrlKey: true });
    press({ key: 'c', altKey: true });
    expect(takeEarlyPalette()).toEqual({ open: true, typed: '' });
  });

  it('forgets what was typed once the early request is cancelled', () => {
    boot();
    press({ key: '/' });
    press({ key: 'x' });
    press({ key: 'Escape' });
    press({ key: '/' });
    press({ key: 'y' });
    expect(takeEarlyPalette()).toEqual({ open: true, typed: 'y' });

    boot();
    press({ key: 'k', ctrlKey: true });
    press({ key: 'x' });
    press({ key: 'k', ctrlKey: true });
    expect(takeEarlyPalette()).toEqual({ open: false, typed: '' });
  });

  it('leaves what is typed into a field to the field', () => {
    boot();
    const input = field();
    input.focus();
    press({ key: 'k', ctrlKey: true }, input);
    press({ key: 'z' }, input);
    expect(takeEarlyPalette()).toEqual({ open: true, typed: '' });
  });

  it('stops listening after the hand-over', () => {
    boot();
    takeEarlyPaletteRequest();
    const early = { requested: false, stop: () => undefined };
    host.__earlyPalette = early;
    press({ key: '/' });
    expect(early.requested).toBe(false);
  });

  it('never throws on malformed events whose target getter or preventDefault throws', () => {
    boot();
    const uncaught: unknown[] = [];
    const onError = (event: ErrorEvent) => {
      event.preventDefault();
      uncaught.push(event.error);
    };
    window.addEventListener('error', onError);
    try {
      const badTargetKey = new KeyboardEvent('keydown', { key: '/', bubbles: true });
      Object.defineProperty(badTargetKey, 'target', {
        get() {
          throw new TypeError('hostile target');
        },
      });
      window.dispatchEvent(badTargetKey);

      const badPreventKey = new KeyboardEvent('keydown', {
        key: 'k',
        ctrlKey: true,
        bubbles: true,
      });
      badPreventKey.preventDefault = () => {
        throw new TypeError('hostile preventDefault');
      };
      window.dispatchEvent(badPreventKey);

      const badTargetFocus = new FocusEvent('focusin', { bubbles: true });
      Object.defineProperty(badTargetFocus, 'target', {
        get() {
          throw new TypeError('hostile focus target');
        },
      });
      window.dispatchEvent(badTargetFocus);

      expect(uncaught).toEqual([]);
    } finally {
      window.removeEventListener('error', onError);
    }
  });
});
