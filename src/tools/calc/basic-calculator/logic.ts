import Decimal from 'decimal.js';

/*
 * A four-function keypad calculator as a pure state machine: `press(state, key)` returns the
 * next state. Numbers are kept as decimal strings and worked with decimal.js, so 0.1 + 0.2 is
 * exactly 0.3 rather than the nearest binary fraction. Results keep more digits than are shown
 * (as a desk calculator's guard digits do), so 1 ÷ 3 × 3 comes back to 1.
 */

/** A private decimal.js, so this tool's settings never change another tool's. */
const D = Decimal.clone({
  precision: 34,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -40,
  toExpPos: 40,
});

/** Digits a person may type into one number. */
export const MAX_DIGITS = 16;
/** Significant digits shown for a result. */
export const SHOWN_DIGITS = 16;
/** Results this large are refused rather than shown. */
const LIMIT = new D('1e1000');
/** Lines kept on the tape; the oldest drop off. */
export const MAX_TAPE = 500;

export type Operator = 'add' | 'subtract' | 'multiply' | 'divide';

export type Key =
  | { type: 'digit'; digit: string }
  | { type: 'point' }
  | { type: 'operator'; operator: Operator }
  | { type: 'equals' }
  | { type: 'percent' }
  | { type: 'negate' }
  | { type: 'backspace' }
  | { type: 'clearEntry' }
  | { type: 'clearAll' }
  | { type: 'clearTape' }
  | { type: 'memoryClear' }
  | { type: 'memoryRecall' }
  | { type: 'memoryAdd' }
  | { type: 'memorySubtract' };

export type Fault = 'divideByZero' | 'tooLarge';

/** One finished sum on the tape. Values are as the display shows them. */
export type TapeLine = { left: string; operator: Operator; right: string; result: string };

/** What a key press produced that someone should hear about. */
export type CalcEvent =
  | { kind: 'result'; value: string }
  | { kind: 'fault'; fault: Fault }
  | { kind: 'memory'; value: string | null }
  | { kind: 'cleared' };

export type CalcState = {
  /** The number on the display, as typed ("12.50") or as a full-precision decimal. */
  entry: string;
  /** True while the entry is the person's own typing, digit by digit. */
  typing: boolean;
  /** True when the next digit starts a new number rather than extending this one. */
  fresh: boolean;
  /** True when the entry is a number given since the last operator key. */
  operandReady: boolean;
  /** The left-hand number and the operator waiting for its right-hand number. */
  pending: { left: string; operator: Operator } | null;
  /** The last operation finished with =, repeated by pressing = again. */
  repeat: { operator: Operator; right: string } | null;
  memory: string | null;
  fault: Fault | null;
  tape: TapeLine[];
  event: CalcEvent | null;
};

export const initialState: CalcState = {
  entry: '0',
  typing: true,
  fresh: true,
  operandReady: false,
  pending: null,
  repeat: null,
  memory: null,
  fault: null,
  tape: [],
  event: null,
};

class Fail extends Error {
  constructor(readonly fault: Fault) {
    super(fault);
  }
}

function checked(result: Decimal): string {
  if (!result.isFinite() || result.abs().gte(LIMIT)) throw new Fail('tooLarge');
  // -0 has no place on a calculator display.
  return result.isZero() ? '0' : result.toString();
}

/** Works out `left operator right` exactly. Throws for division by zero and for overflow. */
export function operate(left: string, operator: Operator, right: string): string {
  const a = new D(left);
  const b = new D(right);
  switch (operator) {
    case 'add':
      return checked(a.plus(b));
    case 'subtract':
      return checked(a.minus(b));
    case 'multiply':
      return checked(a.times(b));
    case 'divide':
      if (b.isZero()) throw new Fail('divideByZero');
      return checked(a.dividedBy(b));
  }
}

/** The number an entry stands for. A typed entry may end in a point or read "-0". */
function value(entry: string): string {
  const text = entry.endsWith('.') ? entry.slice(0, -1) : entry;
  const number = new D(text === '' || text === '-' ? '0' : text);
  return number.isZero() ? '0' : number.toString();
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * A number as the display shows it: thousands separated, at most sixteen significant digits,
 * and in scientific form ("1.5e+20") when it is too large or too small for plain digits.
 */
export function formatNumber(text: string): string {
  const rounded = new D(text).toSignificantDigits(SHOWN_DIGITS);
  if (rounded.isZero()) return '0';
  const size = rounded.abs();
  if (size.gte('1e16') || size.lt('1e-9')) {
    return rounded.toExponential().replace(/\.?0+e/, 'e');
  }
  const plain = rounded.toFixed();
  const negative = plain.startsWith('-');
  const [whole = '0', fraction] = (negative ? plain.slice(1) : plain).split('.');
  return (negative ? '-' : '') + groupThousands(whole) + (fraction ? `.${fraction}` : '');
}

/** The entry as typed, with thousands separators, keeping a trailing point or zeros. */
function formatTyped(entry: string): string {
  const negative = entry.startsWith('-');
  const body = negative ? entry.slice(1) : entry;
  const point = body.indexOf('.');
  const whole = point === -1 ? body : body.slice(0, point);
  const rest = point === -1 ? '' : body.slice(point);
  return (negative ? '-' : '') + groupThousands(whole === '' ? '0' : whole) + rest;
}

/** What the main display shows (an empty string while a fault is shown instead). */
export function display(state: CalcState): string {
  if (state.fault) return '';
  return state.typing ? formatTyped(state.entry) : formatNumber(state.entry);
}

/** The number to copy: as shown, without thousands separators. */
export function plainValue(state: CalcState): string {
  return display(state).replaceAll(',', '');
}

function countDigits(entry: string): number {
  // Zeros after the point count: only the leading zeros of the whole part are free.
  const [whole = '', fraction = ''] = entry.replace(/[^0-9.]/g, '').split('.');
  return whole.replace(/^0+/, '').length + fraction.length;
}

function withResult(state: CalcState, result: string): CalcState {
  return { ...state, entry: result, typing: false, fresh: true };
}

function addToTape(tape: readonly TapeLine[], line: TapeLine): TapeLine[] {
  const next = [...tape, line];
  return next.length > MAX_TAPE ? next.slice(next.length - MAX_TAPE) : next;
}

function tapeLine(left: string, operator: Operator, right: string, result: string): TapeLine {
  return {
    left: formatNumber(left),
    operator,
    right: formatNumber(right),
    result: formatNumber(result),
  };
}

/** Everything but the memory and the tape starts again. */
function recover(state: CalcState): CalcState {
  return { ...initialState, memory: state.memory, tape: state.tape };
}

function finish(state: CalcState, left: string, operator: Operator, right: string): CalcState {
  const result = operate(left, operator, right);
  return {
    ...withResult(state, result),
    pending: null,
    operandReady: false,
    repeat: { operator, right },
    tape: addToTape(state.tape, tapeLine(left, operator, right, result)),
    event: { kind: 'result', value: formatNumber(result) },
  };
}

function pressInner(state: CalcState, key: Key): CalcState {
  if (state.fault) {
    // After a fault only a fresh start makes sense: a key that begins a number begins one.
    const clean = recover(state);
    switch (key.type) {
      case 'digit':
      case 'point':
      case 'memoryRecall':
      case 'memoryClear':
        return pressInner(clean, key);
      case 'clearTape':
        return { ...state, tape: [] };
      case 'clearAll':
      case 'clearEntry':
      case 'backspace':
        return { ...clean, event: { kind: 'cleared' } };
      default:
        return state;
    }
  }

  switch (key.type) {
    case 'digit': {
      if (!/^[0-9]$/.test(key.digit)) return state;
      if (state.fresh) {
        return { ...state, entry: key.digit, typing: true, fresh: false, operandReady: true };
      }
      if (countDigits(state.entry) >= MAX_DIGITS) return state;
      const entry =
        state.entry === '0'
          ? key.digit
          : state.entry === '-0'
            ? `-${key.digit}`
            : state.entry + key.digit;
      return { ...state, entry, operandReady: true };
    }
    case 'point': {
      if (state.fresh) {
        return { ...state, entry: '0.', typing: true, fresh: false, operandReady: true };
      }
      if (state.entry.includes('.')) return state;
      return { ...state, entry: `${state.entry}.`, operandReady: true };
    }
    case 'operator': {
      if (state.pending && state.operandReady) {
        // 2 + 3 × works out 2 + 3 first, left to right, as a keypad calculator does.
        const right = value(state.entry);
        const result = operate(state.pending.left, state.pending.operator, right);
        return {
          ...withResult(state, result),
          pending: { left: result, operator: key.operator },
          operandReady: false,
          tape: addToTape(
            state.tape,
            tapeLine(state.pending.left, state.pending.operator, right, result),
          ),
          event: { kind: 'result', value: formatNumber(result) },
        };
      }
      // A second operator in a row replaces the first.
      const left = state.pending && !state.operandReady ? state.pending.left : value(state.entry);
      return {
        ...state,
        entry: left,
        typing: false,
        fresh: true,
        operandReady: false,
        pending: { left, operator: key.operator },
      };
    }
    case 'equals': {
      if (state.pending) {
        return finish(state, state.pending.left, state.pending.operator, value(state.entry));
      }
      if (state.repeat) {
        return finish(state, value(state.entry), state.repeat.operator, state.repeat.right);
      }
      return state.typing ? withResult(state, value(state.entry)) : state;
    }
    case 'percent': {
      const current = value(state.entry);
      // 200 + 10 % adds ten percent of 200; 200 × 10 % multiplies by a tenth.
      const ofLeft =
        state.pending &&
        (state.pending.operator === 'add' || state.pending.operator === 'subtract');
      const result = ofLeft
        ? checked(new D(state.pending?.left ?? '0').times(current).dividedBy(100))
        : checked(new D(current).dividedBy(100));
      return {
        ...withResult(state, result),
        operandReady: true,
        event: { kind: 'result', value: formatNumber(result) },
      };
    }
    case 'negate': {
      if (state.typing) {
        const entry = state.entry.startsWith('-') ? state.entry.slice(1) : `-${state.entry}`;
        return { ...state, entry, fresh: false, operandReady: true };
      }
      return { ...state, entry: checked(new D(state.entry).negated()), operandReady: true };
    }
    case 'backspace': {
      if (!state.typing || state.fresh) return state;
      const shorter = state.entry.slice(0, -1);
      const entry = shorter === '' || shorter === '-' || shorter === '-0' ? '0' : shorter;
      return { ...state, entry };
    }
    case 'clearEntry':
      return { ...state, entry: '0', typing: true, fresh: true, operandReady: false };
    case 'clearAll':
      return { ...recover(state), event: { kind: 'cleared' } };
    case 'clearTape':
      return { ...state, tape: [] };
    case 'memoryClear':
      return { ...state, memory: null, event: { kind: 'memory', value: null } };
    case 'memoryRecall': {
      if (state.memory === null) return state;
      return {
        ...state,
        entry: state.memory,
        typing: false,
        fresh: true,
        operandReady: true,
        event: { kind: 'result', value: formatNumber(state.memory) },
      };
    }
    case 'memoryAdd':
    case 'memorySubtract': {
      const current = value(state.entry);
      const memory = operate(
        state.memory ?? '0',
        key.type === 'memoryAdd' ? 'add' : 'subtract',
        current,
      );
      // Typing after M+ starts a new number, as on a desk calculator.
      return {
        ...withResult(state, current),
        memory,
        event: { kind: 'memory', value: formatNumber(memory) },
      };
    }
  }
}

/** The state after one key. A division by zero or an overflow leaves a fault on the display. */
export function press(state: CalcState, key: Key): CalcState {
  const quiet = state.event ? { ...state, event: null } : state;
  try {
    return pressInner(quiet, key);
  } catch (error) {
    if (error instanceof Fail) {
      return {
        ...recover(quiet),
        fault: error.fault,
        event: { kind: 'fault', fault: error.fault },
      };
    }
    throw error;
  }
}

/** Presses keys one after another. */
export function pressAll(state: CalcState, keys: readonly Key[]): CalcState {
  return keys.reduce(press, state);
}

const KEYBOARD: ReadonlyMap<string, Key> = new Map<string, Key>([
  ['+', { type: 'operator', operator: 'add' }],
  ['-', { type: 'operator', operator: 'subtract' }],
  ['*', { type: 'operator', operator: 'multiply' }],
  ['x', { type: 'operator', operator: 'multiply' }],
  ['X', { type: 'operator', operator: 'multiply' }],
  ['/', { type: 'operator', operator: 'divide' }],
  ['=', { type: 'equals' }],
  ['Enter', { type: 'equals' }],
  ['%', { type: 'percent' }],
  ['.', { type: 'point' }],
  [',', { type: 'point' }],
  ['Decimal', { type: 'point' }],
  ['Backspace', { type: 'backspace' }],
  ['Delete', { type: 'clearEntry' }],
  ['Escape', { type: 'clearAll' }],
  ['F9', { type: 'negate' }],
]);

/** The calculator key for a keyboard key (KeyboardEvent.key), or null when it has none. */
export function keyFromKeyboard(name: string): Key | null {
  if (/^[0-9]$/.test(name)) return { type: 'digit', digit: name };
  return KEYBOARD.get(name) ?? null;
}
