import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

/** The parts of a KeyboardEvent this tool shows, copied out so the event itself is not kept. */
export type KeySnapshot = {
  type: 'keydown' | 'keyup';
  key: string;
  code: string;
  keyCode: number;
  which: number;
  location: number;
  repeat: boolean;
  isComposing: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  /** `getModifierState('CapsLock')`, or null where the browser cannot tell. */
  capsLock: boolean | null;
};

type EventLike = Omit<KeySnapshot, 'capsLock' | 'type' | 'which'> & {
  type: string;
  which?: number;
  getModifierState?: (key: string) => boolean;
};

const CAPS_LOCK = code`CapsLock`;

export function snapshotOf(event: EventLike): KeySnapshot {
  let capsLock: boolean | null = null;
  try {
    capsLock = event.getModifierState ? event.getModifierState(CAPS_LOCK) : null;
  } catch {
    capsLock = null;
  }
  return {
    type: event.type === 'keyup' ? 'keyup' : 'keydown',
    key: event.key ?? '',
    code: event.code ?? '',
    keyCode: event.keyCode ?? 0,
    which: event.which ?? event.keyCode ?? 0,
    location: event.location ?? 0,
    repeat: Boolean(event.repeat),
    isComposing: Boolean(event.isComposing),
    ctrlKey: event.ctrlKey,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    metaKey: event.metaKey,
    capsLock,
  };
}

export function locationName(location: number): string {
  switch (location) {
    case 0:
      return s.locStandard;
    case 1:
      return s.locLeft;
    case 2:
      return s.locRight;
    case 3:
      return s.locNumpad;
    default:
      return s.unknown;
  }
}

/** Modifier names held during the event, in the conventional order. */
export function modifiers(k: KeySnapshot): string[] {
  const held: string[] = [];
  if (k.ctrlKey) held.push(s.mCtrl);
  if (k.altKey) held.push(s.mAlt);
  if (k.shiftKey) held.push(s.mShift);
  if (k.metaKey) held.push(s.mMeta);
  return held;
}

/** How the key itself reads in a shortcut: a letter in capitals, Space for " ". */
export function keyName(key: string): string {
  if (key === ' ') return s.spaceKey;
  if ([...key].length !== 1) return key;
  const upper = key.toLocaleUpperCase();
  return [...upper].length === 1 ? upper : key;
}

const MODIFIER_NAMES = new Map<string, string>([
  [code`Control`, s.mCtrl],
  [code`Shift`, s.mShift],
  [code`Alt`, s.mAlt],
  [code`AltGraph`, s.mAlt],
  [code`Meta`, s.mMeta],
  [code`OS`, s.mMeta],
]);

/** The event as a shortcut a person would write: `Ctrl + Shift + K`. */
export function combo(k: KeySnapshot): string {
  const held = modifiers(k);
  const own = MODIFIER_NAMES.get(k.key);
  // A modifier on its own: on key down it is already among those held, on key up it is not.
  if (own) return s.joinKeys(held.includes(own) ? held : [...held, own]);
  return s.joinKeys([...held, keyName(k.key || k.code)]);
}

/** A JavaScript string literal in single quotes. */
export function quote(text: string): string {
  return code`'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/** A JavaScript condition that matches this key press by physical key and modifiers. */
export function matchSnippet(k: KeySnapshot): string {
  const parts: string[] = [];
  if (k.code) parts.push(code`event.code === ${quote(k.code)}`);
  else parts.push(code`event.key === ${quote(k.key)}`);
  if (!MODIFIER_NAMES.get(k.key)) {
    parts.push(code`${k.ctrlKey ? '' : '!'}event.ctrlKey`);
    parts.push(code`${k.altKey ? '' : '!'}event.altKey`);
    parts.push(code`${k.shiftKey ? '' : '!'}event.shiftKey`);
    parts.push(code`${k.metaKey ? '' : '!'}event.metaKey`);
  }
  return parts.join(code` &&\n  `);
}

const bool = (value: boolean) => (value ? s.yes : s.no);

export function eventReadout(k: KeySnapshot): Readout {
  const label = combo(k);
  const rows: ReadoutRow[] = [
    { label: s.key, value: quote(k.key), mono: true, copy: true },
    { label: s.code, value: quote(k.code), mono: true, copy: true },
    { label: s.keyCode, value: String(k.keyCode), mono: true, hint: s.keyCodeHint },
    { label: s.which, value: String(k.which), mono: true },
    { label: s.location, value: s.locationValue(k.location, locationName(k.location)), mono: true },
    { label: s.modifiers, value: modifiers(k).join(', ') || s.none },
    { label: s.repeat, value: bool(k.repeat), mono: true },
    { label: s.isComposing, value: bool(k.isComposing), mono: true },
    {
      label: s.capsLock,
      value: k.capsLock === null ? s.unknown : k.capsLock ? s.on : s.off,
    },
  ];
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.key, value: k.key === ' ' ? s.spaceKey : k.key || s.unknown },
        { label: s.code, value: k.code || s.unknown },
        { label: s.keyCode, value: String(k.keyCode) },
      ],
    },
    { kind: 'rows', rows },
    { kind: 'rows', title: s.shortcut, rows: [{ label: s.shortcut, value: label, copy: true }] },
    { kind: 'code', title: s.match, text: matchSnippet(k) },
  ];
  if (k.key === 'Unidentified' || k.key === 'Process' || k.keyCode === 229) {
    sections.push({ kind: 'note', tone: 'info', text: s.unidentifiedNote });
  }
  if (k.key === 'Dead') sections.push({ kind: 'note', tone: 'info', text: s.deadNote });
  return {
    summary: { tone: 'info', text: k.type === 'keyup' ? s.released(label) : s.pressed(label) },
    sections,
  };
}

export const LOG_LIMIT = 50;

/** Adds an event to the front of the log, keeping at most `limit`. */
export function pushLog<T>(log: readonly T[], entry: T, limit = LOG_LIMIT): T[] {
  return [entry, ...log].slice(0, Math.max(0, limit));
}

export function logRow(k: KeySnapshot): string[] {
  return [
    k.type === 'keyup' ? s.up : k.repeat ? s.repeated : s.down,
    quote(k.key),
    k.code,
    String(k.keyCode),
    locationName(k.location),
    modifiers(k).join(', ') || s.none,
  ];
}

// ------------------------------------------------------------- keyboard

export type KeyCap = { code: string; label: string; width: number };

const SYMBOLS: Record<string, string> = {
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
};

const WORDS: Record<string, string> = {
  Escape: s.capEsc,
  Backspace: s.capBackspace,
  Tab: s.capTab,
  CapsLock: s.capCaps,
  Enter: s.capEnter,
  ShiftLeft: s.capShift,
  ShiftRight: s.capShift,
  ControlLeft: s.capCtrl,
  ControlRight: s.capCtrl,
  AltLeft: s.capAlt,
  AltRight: s.capAlt,
  MetaLeft: s.capMeta,
  MetaRight: s.capMeta,
  ContextMenu: s.capMenu,
  Space: s.capSpace,
};

/** What is printed on the cap for a physical key code. */
export function capLabel(keyCode: string): string {
  const letter = /^Key([A-Z])$/.exec(keyCode);
  if (letter) return letter[1] as string;
  const digit = /^Digit(\d)$/.exec(keyCode);
  if (digit) return digit[1] as string;
  if (/^F\d{1,2}$/.test(keyCode)) return keyCode;
  return (
    (Object.hasOwn(SYMBOLS, keyCode) ? SYMBOLS[keyCode] : undefined) ??
    (Object.hasOwn(WORDS, keyCode) ? WORDS[keyCode] : undefined) ??
    keyCode
  );
}

const WIDTHS: Record<string, number> = {
  Backspace: 2,
  Tab: 1.5,
  Backslash: 1.5,
  CapsLock: 1.75,
  Enter: 2.25,
  ShiftLeft: 2.25,
  ShiftRight: 2.75,
  ControlLeft: 1.25,
  MetaLeft: 1.25,
  AltLeft: 1.25,
  Space: 6.25,
  AltRight: 1.25,
  MetaRight: 1.25,
  ContextMenu: 1.25,
  ControlRight: 1.25,
};

const ROWS = [
  code`Escape F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12`,
  code`Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace`,
  code`Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash`,
  code`CapsLock KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Enter`,
  code`ShiftLeft KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight`,
  code`ControlLeft MetaLeft AltLeft Space AltRight MetaRight ContextMenu ControlRight`,
];

/** A US (ANSI) main block, by physical key code. Every full row is 15 units wide. */
export const KEYBOARD: KeyCap[][] = ROWS.map((row) =>
  row.split(' ').map((c) => ({ code: c, label: capLabel(c), width: WIDTHS[c] ?? 1 })),
);

export const ARROWS: KeyCap[] = code`ArrowLeft ArrowUp ArrowDown ArrowRight`
  .split(' ')
  .map((c) => ({ code: c, label: capLabel(c), width: 1 }));

/** Applies an event to the set of physical keys held now. */
export function nextHeld(held: ReadonlySet<string>, k: KeySnapshot): Set<string> {
  const next = new Set(held);
  if (!k.code) return next;
  if (k.type === 'keydown') next.add(k.code);
  else next.delete(k.code);
  // macOS sends no keyup for other keys while Meta is held, so releasing Meta clears them.
  if (k.type === 'keyup' && (k.code === 'MetaLeft' || k.code === 'MetaRight')) next.clear();
  return next;
}

export function keyboardAlt(held: ReadonlySet<string>): string {
  if (held.size === 0) return s.keyboardAltNone;
  return s.keyboardAlt([...held].map(capLabel).join(', '));
}
