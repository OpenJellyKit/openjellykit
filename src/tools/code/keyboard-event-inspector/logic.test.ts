import { describe, expect, it } from 'vitest';
import {
  ARROWS,
  capLabel,
  combo,
  eventReadout,
  KEYBOARD,
  keyboardAlt,
  keyName,
  locationName,
  logRow,
  matchSnippet,
  modifiers,
  nextHeld,
  pushLog,
  quote,
  snapshotOf,
  type KeySnapshot,
} from './logic';

function key(partial: Partial<KeySnapshot>): KeySnapshot {
  return {
    type: 'keydown',
    key: 'k',
    code: 'KeyK',
    keyCode: 75,
    which: 75,
    location: 0,
    repeat: false,
    isComposing: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    capsLock: false,
    ...partial,
  };
}

describe('snapshotOf', () => {
  it('copies the fields of an event and asks for Caps Lock', () => {
    const asked: string[] = [];
    const snap = snapshotOf({
      type: 'keydown',
      key: 'A',
      code: 'KeyA',
      keyCode: 65,
      location: 0,
      repeat: true,
      isComposing: false,
      ctrlKey: false,
      shiftKey: true,
      altKey: false,
      metaKey: false,
      getModifierState: (name) => {
        asked.push(name);
        return true;
      },
    });
    expect(asked).toEqual(['CapsLock']);
    expect(snap).toMatchObject({ key: 'A', which: 65, repeat: true, capsLock: true });
  });

  it('reports Caps Lock as unknown when the browser cannot say', () => {
    const snap = snapshotOf({
      ...key({}),
      type: 'keyup',
      getModifierState: () => {
        throw new Error('not supported');
      },
    });
    expect(snap.capsLock).toBeNull();
    expect(snap.type).toBe('keyup');
  });
});

describe('names', () => {
  it('names every location', () => {
    expect([0, 1, 2, 3, 9].map(locationName)).toEqual([
      'Standard',
      'Left',
      'Right',
      'Numpad',
      'Unknown',
    ]);
  });

  it('writes keys as they appear in shortcuts', () => {
    expect(keyName(' ')).toBe('Space');
    expect(keyName('k')).toBe('K');
    // One key stays one character: ß has no single-letter capital in toUpperCase.
    expect(keyName('ß')).toBe('ß');
    expect(keyName('ŉ')).toBe('ŉ');
    expect(keyName('é')).toBe('É');
    expect(keyName('😀')).toBe('😀');
    expect(keyName('ArrowLeft')).toBe('ArrowLeft');
    expect(keyName('')).toBe('');
  });

  it('builds shortcuts in a fixed modifier order', () => {
    expect(combo(key({ ctrlKey: true, shiftKey: true }))).toBe('Ctrl + Shift + K');
    expect(combo(key({ metaKey: true, altKey: true }))).toBe('Alt + Meta + K');
    expect(combo(key({}))).toBe('K');
    expect(combo(key({ key: '', code: 'F13' }))).toBe('F13');
  });

  it('does not repeat a modifier pressed on its own', () => {
    expect(combo(key({ key: 'Shift', code: 'ShiftLeft', shiftKey: true, location: 1 }))).toBe(
      'Shift',
    );
    expect(combo(key({ type: 'keyup', key: 'Shift', code: 'ShiftLeft' }))).toBe('Shift');
    expect(combo(key({ key: 'Control', code: 'ControlRight', ctrlKey: true }))).toBe('Ctrl');
    expect(combo(key({ key: 'Alt', code: 'AltLeft', ctrlKey: true, altKey: true }))).toBe(
      'Ctrl + Alt',
    );
  });

  it('lists modifiers', () => {
    expect(modifiers(key({}))).toEqual([]);
    expect(modifiers(key({ ctrlKey: true, altKey: true, shiftKey: true, metaKey: true }))).toEqual([
      'Ctrl',
      'Alt',
      'Shift',
      'Meta',
    ]);
  });

  it('is not fooled by keys named like object properties', () => {
    expect(combo(key({ key: 'constructor' }))).toBe('constructor');
    expect(capLabel('__proto__')).toBe('__proto__');
    expect(capLabel('toString')).toBe('toString');
  });
});

describe('quote and matchSnippet', () => {
  it('writes valid single-quoted JavaScript strings', () => {
    expect(quote('a')).toBe("'a'");
    expect(quote("'")).toBe("'\\''");
    expect(quote('\\')).toBe("'\\\\'");
    expect(quote('é')).toBe("'é'");
  });

  it('matches by physical key and every modifier', () => {
    expect(matchSnippet(key({ ctrlKey: true }))).toBe(
      "event.code === 'KeyK' &&\n  event.ctrlKey &&\n  !event.altKey &&\n  !event.shiftKey &&\n  !event.metaKey",
    );
    expect(matchSnippet(key({ key: 'Shift', code: 'ShiftLeft', shiftKey: true }))).toBe(
      "event.code === 'ShiftLeft'",
    );
    expect(matchSnippet(key({ key: 'Unidentified', code: '' }))).toBe(
      "event.key === 'Unidentified' &&\n  !event.ctrlKey &&\n  !event.altKey &&\n  !event.shiftKey &&\n  !event.metaKey",
    );
  });
});

describe('eventReadout', () => {
  it('summarises a press and a release', () => {
    expect(eventReadout(key({ shiftKey: true, key: 'K' })).summary?.text).toBe('Pressed Shift + K');
    expect(eventReadout(key({ type: 'keyup' })).summary?.text).toBe('Released K');
  });

  it('shows the raw values', () => {
    const r = eventReadout(key({ key: ' ', code: 'Space', keyCode: 32, which: 32, location: 0 }));
    expect(r.sections[0]).toMatchObject({
      stats: [{ value: 'Space' }, { value: 'Space' }, { value: '32' }],
    });
    // The headline must show event.key as it is, not as a shortcut would write it.
    expect(eventReadout(key({})).sections[0]).toMatchObject({
      stats: [{ value: 'k' }, { value: 'KeyK' }, { value: '75' }],
    });
    const rows = r.sections[1];
    expect(rows?.kind === 'rows' && rows.rows.map((x) => x.value)).toEqual([
      "' '",
      "'Space'",
      '32',
      '32',
      '0 (Standard)',
      'None',
      'false',
      'false',
      'Off',
    ]);
  });

  it('explains composition and dead keys', () => {
    const ime = eventReadout(key({ key: 'Process', code: 'KeyA', keyCode: 229 }));
    expect(ime.sections.some((x) => x.kind === 'note' && x.text.includes('composing'))).toBe(true);
    const dead = eventReadout(key({ key: 'Dead', code: 'BracketLeft' }));
    expect(dead.sections.some((x) => x.kind === 'note' && x.text.startsWith('A dead key'))).toBe(
      true,
    );
    expect(eventReadout(key({})).sections.some((x) => x.kind === 'note')).toBe(false);
  });
});

describe('log', () => {
  it('keeps the newest events first, up to the limit', () => {
    let log: number[] = [];
    for (let i = 0; i < 120; i++) log = pushLog(log, i, 50);
    expect(log).toHaveLength(50);
    expect(log[0]).toBe(119);
    expect(log.at(-1)).toBe(70);
    expect(pushLog([], 1, 0)).toEqual([]);
  });

  it('formats a row', () => {
    expect(logRow(key({ repeat: true, ctrlKey: true }))).toEqual([
      'down (repeat)',
      "'k'",
      'KeyK',
      '75',
      'Standard',
      'Ctrl',
    ]);
    expect(logRow(key({ type: 'keyup', location: 3 }))[0]).toBe('up');
  });
});

describe('keyboard', () => {
  it('draws rows of equal width (15 units) below the function row', () => {
    for (const row of KEYBOARD.slice(1)) {
      expect(row.reduce((sum, cap) => sum + cap.width, 0)).toBeCloseTo(15);
    }
    const codes = [...KEYBOARD.flat(), ...ARROWS].map((c) => c.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toHaveLength(13 + 14 + 14 + 13 + 12 + 8 + 4);
  });

  it('labels caps', () => {
    expect(capLabel('KeyQ')).toBe('Q');
    expect(capLabel('Digit0')).toBe('0');
    expect(capLabel('F12')).toBe('F12');
    expect(capLabel('Backquote')).toBe('`');
    expect(capLabel('ArrowUp')).toBe('↑');
    expect(capLabel('ShiftRight')).toBe('Shift');
    expect(capLabel('NumpadAdd')).toBe('NumpadAdd');
  });

  it('tracks held keys', () => {
    let held: Set<string> = new Set();
    held = nextHeld(held, key({ code: 'ShiftLeft', key: 'Shift' }));
    held = nextHeld(held, key({ code: 'KeyA', key: 'A' }));
    expect([...held]).toEqual(['ShiftLeft', 'KeyA']);
    expect(keyboardAlt(held)).toBe('Keyboard diagram. Held now: Shift, A.');
    held = nextHeld(held, key({ type: 'keyup', code: 'KeyA' }));
    expect([...held]).toEqual(['ShiftLeft']);
    held = nextHeld(held, key({ code: '' }));
    expect(held.size).toBe(1);
    held = nextHeld(new Set(['MetaLeft', 'KeyC']), key({ type: 'keyup', code: 'MetaLeft' }));
    expect(held.size).toBe(0);
    expect(keyboardAlt(held)).toBe('Keyboard diagram. No key is held.');
  });
});
