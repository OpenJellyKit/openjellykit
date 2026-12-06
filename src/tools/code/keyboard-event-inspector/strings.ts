import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/keyboard-event-inspector', {
  captureTitle: 'Press a key',
  captureLabel: 'Key capture: press keys here',
  capturePlaceholder: 'Click or tap here, then press any key…',
  captureHint:
    'Keys pressed here are not passed on to the page, so most browser shortcuts are held back. Tab still moves focus on, and is logged as it leaves.',
  includeKeyup: 'Log key releases too',
  lastEvent: 'Last event',
  keyboard: 'Keyboard',
  log: 'Event log',
  clearLog: 'Clear log',
  nothingYet: 'No key pressed yet',
  nothingYetHint: 'Focus the box above and press a key to see its key, code and modifier state.',
  emptyLog: 'Events appear here, newest first.',
  logLimit: (max: number) => `The newest ${max} events are kept.`,

  // Readout
  pressed: (combo: string) => `Pressed ${combo}`,
  released: (combo: string) => `Released ${combo}`,
  key: 'key',
  code: 'code',
  keyCode: 'keyCode',
  keyCodeHint: 'Deprecated, but still sent by every browser; varies with keyboard layout.',
  which: 'which',
  location: 'location',
  modifiers: 'Modifiers held',
  repeat: 'repeat',
  isComposing: 'isComposing',
  capsLock: 'Caps Lock',
  on: 'On',
  off: 'Off',
  unknown: 'Unknown',
  none: 'None',
  yes: 'true',
  no: 'false',
  shortcut: 'As a shortcut',
  match: 'Match it in JavaScript',
  unidentifiedNote:
    'The key is “Unidentified” or “Process”: an on-screen keyboard or an input method is composing text, and the browser does not say which key was pressed.',
  deadNote:
    'A dead key starts an accented character; the accent arrives with the next key. Its key value is “Dead”.',

  // Locations
  locStandard: 'Standard',
  locLeft: 'Left',
  locRight: 'Right',
  locNumpad: 'Numpad',
  locationValue: (n: number, name: string) => `${n} (${name})`,

  // Modifier names
  mCtrl: 'Ctrl',
  mShift: 'Shift',
  mAlt: 'Alt',
  mMeta: 'Meta',
  joinKeys: (parts: string[]) => parts.join(' + '),
  spaceKey: 'Space',

  // Log table
  colType: 'Event',
  colKey: 'key',
  colCode: 'code',
  colKeyCode: 'keyCode',
  colLocation: 'Location',
  colModifiers: 'Modifiers',
  down: 'down',
  up: 'up',
  repeated: 'down (repeat)',

  // Keyboard
  keyboardAlt: (pressed: string) => `Keyboard diagram. Held now: ${pressed}.`,
  keyboardAltNone: 'Keyboard diagram. No key is held.',
  keyboardNote:
    'The diagram is a US layout drawn by physical position (code). Keys it does not show, such as the numeric keypad or media keys, still appear in the log.',
  legend: 'Held keys are filled; keys pressed earlier carry a dot.',
  capEsc: 'Esc',
  capBackspace: 'Backspace',
  capTab: 'Tab',
  capCaps: 'Caps',
  capEnter: 'Enter',
  capShift: 'Shift',
  capCtrl: 'Ctrl',
  capAlt: 'Alt',
  capMeta: 'Meta',
  capMenu: 'Menu',
  capSpace: 'Space',
});
