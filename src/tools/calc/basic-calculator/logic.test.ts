import { describe, expect, it } from 'vitest';
import {
  display,
  formatNumber,
  initialState,
  keyFromKeyboard,
  MAX_TAPE,
  operate,
  plainValue,
  press,
  pressAll,
  type CalcState,
  type Key,
} from './logic';

/** Presses keyboard keys, one character each; `n` stands for the sign change key. */
function run(keys: string, state: CalcState = initialState): CalcState {
  return pressAll(
    state,
    [...keys].map((name): Key => {
      if (name === 'n') return { type: 'negate' };
      const key = keyFromKeyboard(name);
      if (!key) throw new RangeError(name);
      return key;
    }),
  );
}

const shown = (keys: string, state?: CalcState) => display(run(keys, state));

const memoryAdd: Key = { type: 'memoryAdd' };
const memorySubtract: Key = { type: 'memorySubtract' };
const memoryRecall: Key = { type: 'memoryRecall' };
const memoryClear: Key = { type: 'memoryClear' };

describe('exact decimal arithmetic', () => {
  it('adds decimals without binary noise', () => {
    expect(shown('0.1+0.2=')).toBe('0.3');
    expect(shown('0.1*3=')).toBe('0.3');
    expect(shown('1.1-2.2+3.3=')).toBe('2.2');
    expect(shown('0.3-0.1=')).toBe('0.2');
    expect(shown('1.005*1000=')).toBe('1,005');
  });

  it('works the four operations', () => {
    expect(shown('12+7.5=')).toBe('19.5');
    expect(shown('12-7.5=')).toBe('4.5');
    expect(shown('12*7.5=')).toBe('90');
    expect(shown('12/7.5=')).toBe('1.6');
    expect(shown('7-12=')).toBe('-5');
  });

  it('keeps guard digits, so a third times three is one', () => {
    expect(shown('1/3=')).toBe('0.3333333333333333');
    expect(shown('2/3=')).toBe('0.6666666666666667');
    expect(shown('1/3*3=')).toBe('1');
  });

  it('works left to right, as a keypad calculator does', () => {
    const state = run('2+3*4=');
    expect(display(state)).toBe('20');
    expect(state.tape).toEqual([
      { left: '2', operator: 'add', right: '3', result: '5' },
      { left: '5', operator: 'multiply', right: '4', result: '20' },
    ]);
  });

  it('shows the running total when a second operator is pressed', () => {
    const state = run('2+3*');
    expect(display(state)).toBe('5');
    expect(state.event).toEqual({ kind: 'result', value: '5' });
  });

  it('lets a second operator replace the first', () => {
    expect(shown('5+-3=')).toBe('2');
    expect(shown('5*/2=')).toBe('2.5');
  });

  it('repeats the last operation on each further =', () => {
    expect(shown('2+3==')).toBe('8');
    expect(shown('2+3===')).toBe('11');
    expect(shown('10/2==')).toBe('2.5');
    // A new number then = applies the same operation to it.
    expect(shown('2+3=4=')).toBe('7');
  });

  it('uses the left number twice when = follows an operator', () => {
    expect(shown('5+=')).toBe('10');
    expect(shown('6*=')).toBe('36');
  });

  it('works on with the result after =', () => {
    expect(shown('2+3=*4=')).toBe('20');
  });

  it('treats = alone as showing the entry', () => {
    expect(shown('=')).toBe('0');
    expect(shown('42=')).toBe('42');
    expect(run('42=').tape).toEqual([]);
  });
});

describe('percent', () => {
  it('adds or takes away a percentage of the left number', () => {
    expect(shown('200+10%')).toBe('20');
    expect(shown('200+10%=')).toBe('220');
    expect(shown('200-15%=')).toBe('170');
  });

  it('turns a percentage into a fraction for times and divide', () => {
    expect(shown('200*10%=')).toBe('20');
    expect(shown('50/50%=')).toBe('100');
  });

  it('divides a lone number by a hundred', () => {
    expect(shown('50%')).toBe('0.5');
    expect(shown('0.5%')).toBe('0.005');
  });
});

describe('typing a number', () => {
  it('starts from zero and drops a leading zero', () => {
    expect(display(initialState)).toBe('0');
    expect(shown('007')).toBe('7');
    expect(shown('0')).toBe('0');
  });

  it('takes one decimal point and keeps trailing zeros while typing', () => {
    expect(shown('.5')).toBe('0.5');
    expect(shown('1..5')).toBe('1.5');
    expect(shown('1.50')).toBe('1.50');
    expect(shown('1000.')).toBe('1,000.');
    expect(shown('.5+.5=')).toBe('1');
    expect(shown('3,25')).toBe('3.25');
  });

  it('groups thousands as it goes', () => {
    expect(shown('1234567')).toBe('1,234,567');
    expect(shown('1234567.891')).toBe('1,234,567.891');
  });

  it('stops at sixteen digits', () => {
    expect(shown('12345678901234567890')).toBe('1,234,567,890,123,456');
    expect(shown('0.123456789012345678')).toBe('0.1234567890123456');
  });

  it('removes the last digit with backspace, down to zero', () => {
    const state = press(run('123'), { type: 'backspace' });
    expect(display(state)).toBe('12');
    const empty = pressAll(run('1'), [{ type: 'backspace' }, { type: 'backspace' }]);
    expect(display(empty)).toBe('0');
    const negative = press(run('5n'), { type: 'backspace' });
    expect(display(negative)).toBe('0');
  });

  it('leaves a result alone on backspace', () => {
    const state = press(run('2+3='), { type: 'backspace' });
    expect(display(state)).toBe('5');
  });

  it('ignores anything that is not a digit 0 to 9', () => {
    expect(display(press(run('1'), { type: 'digit', digit: '٣' }))).toBe('1');
    expect(display(press(run('1'), { type: 'digit', digit: '12' }))).toBe('1');
  });
});

describe('sign change', () => {
  it('flips the number being typed', () => {
    expect(shown('5n')).toBe('-5');
    expect(shown('5nn')).toBe('5');
    expect(shown('n3')).toBe('-3');
    expect(shown('12.5n')).toBe('-12.5');
  });

  it('flips a result', () => {
    expect(shown('2+3=n')).toBe('-5');
    expect(shown('2+3=n+1=')).toBe('-4');
  });

  it('gives the number after an operator its sign', () => {
    expect(shown('5+3n=')).toBe('2');
  });
});

describe('clearing', () => {
  it('clears the entry and keeps the sum going', () => {
    const state = press(run('5+3'), { type: 'clearEntry' });
    expect(display(state)).toBe('0');
    expect(display(run('4=', state))).toBe('9');
  });

  it('clears everything but the memory and the tape', () => {
    const before = press(run('2+3=7+'), memoryAdd);
    const after = press(before, { type: 'clearAll' });
    expect(display(after)).toBe('0');
    expect(after.pending).toBeNull();
    expect(after.repeat).toBeNull();
    expect(after.memory).toBe('7');
    expect(after.tape).toHaveLength(1);
    expect(after.event).toEqual({ kind: 'cleared' });
  });
});

describe('memory', () => {
  it('adds to, takes from, recalls and clears the memory', () => {
    let state = pressAll(run('5'), [memoryAdd]);
    expect(state.memory).toBe('5');
    expect(state.event).toEqual({ kind: 'memory', value: '5' });
    state = pressAll(run('3', state), [memoryAdd]);
    expect(state.memory).toBe('8');
    state = pressAll(run('0.5', state), [memorySubtract]);
    expect(state.memory).toBe('7.5');
    state = run('2+', state);
    state = press(state, memoryRecall);
    expect(display(state)).toBe('7.5');
    expect(display(run('=', state))).toBe('9.5');
    state = press(state, memoryClear);
    expect(state.memory).toBeNull();
    expect(state.event).toEqual({ kind: 'memory', value: null });
  });

  it('starts a new number after M+', () => {
    const state = run('9', pressAll(run('4'), [memoryAdd]));
    expect(display(state)).toBe('9');
  });

  it('does nothing on recall when the memory is empty', () => {
    const state = run('12');
    expect(press(state, memoryRecall)).toEqual(state);
  });

  it('adds decimals exactly in memory', () => {
    const state = press(run('.2', press(run('.1'), memoryAdd)), memoryAdd);
    expect(state.memory).toBe('0.3');
  });
});

describe('faults', () => {
  it('refuses to divide by zero, then starts again on the next digit', () => {
    const state = run('7/0=');
    expect(state.fault).toBe('divideByZero');
    expect(state.event).toEqual({ kind: 'fault', fault: 'divideByZero' });
    expect(display(state)).toBe('');
    expect(display(run('5', state))).toBe('5');
    expect(run('5', state).fault).toBeNull();
    expect(shown('5+1=', state)).toBe('6');
  });

  it('refuses a division by zero reached with an operator', () => {
    expect(run('7/0+').fault).toBe('divideByZero');
    expect(run('0/0=').fault).toBe('divideByZero');
  });

  it('ignores operators while a fault is shown, and clears it with C or CE', () => {
    const state = run('7/0=');
    expect(run('+', state)).toEqual({ ...state, event: null });
    expect(run('=%n', state)).toEqual({ ...state, event: null });
    expect(press(state, { type: 'clearAll' }).fault).toBeNull();
    expect(press(state, { type: 'clearEntry' }).fault).toBeNull();
  });

  it('keeps memory and tape through a fault', () => {
    const before = press(run('1+1=6'), memoryAdd);
    const state = run('/0=', before);
    expect(state.memory).toBe('6');
    expect(state.tape).toHaveLength(1);
  });

  it('refuses results too large to hold', () => {
    let state = run('9999999999999999*');
    for (let i = 0; i < 80 && !state.fault; i += 1) state = run('=', state);
    expect(state.fault).toBe('tooLarge');
  });
});

describe('formatNumber', () => {
  it('groups thousands and keeps the sign', () => {
    expect(formatNumber('1234567.5')).toBe('1,234,567.5');
    expect(formatNumber('-1234')).toBe('-1,234');
    expect(formatNumber('999')).toBe('999');
    expect(formatNumber('-0')).toBe('0');
  });

  it('switches to scientific form for very large and very small numbers', () => {
    expect(formatNumber('1e20')).toBe('1e+20');
    expect(formatNumber('-0.000000000012')).toBe('-1.2e-11');
    expect(formatNumber('0.000000001')).toBe('0.000000001');
    expect(formatNumber('9999999999999999')).toBe('9,999,999,999,999,999');
    expect(formatNumber('99999999999999999')).toBe('1e+17');
    expect(shown('9999999999999999*9999999999999999=')).toBe('9.999999999999998e+31');
  });

  it('rounds half up at sixteen significant digits', () => {
    expect(formatNumber('0.12345678901234565')).toBe('0.1234567890123457');
  });
});

describe('operate', () => {
  it('agrees with known answers', () => {
    expect(operate('0.1', 'add', '0.2')).toBe('0.3');
    expect(operate('-3', 'multiply', '-4')).toBe('12');
    expect(operate('1', 'divide', '8')).toBe('0.125');
    expect(operate('5', 'subtract', '5')).toBe('0');
  });
});

describe('tape', () => {
  it('records each sum with the values as shown', () => {
    const state = run('1234.5+0.5=');
    expect(state.tape).toEqual([
      { left: '1,234.5', operator: 'add', right: '0.5', result: '1,235' },
    ]);
  });

  it('clears the tape without touching the sum in progress', () => {
    const state = press(run('1+1=5+'), { type: 'clearTape' });
    expect(state.tape).toEqual([]);
    expect(display(run('1=', state))).toBe('6');
    const fault = press(run('1+1=1/0='), { type: 'clearTape' });
    expect(fault.tape).toEqual([]);
    expect(fault.fault).toBe('divideByZero');
  });

  it('keeps only the most recent lines', () => {
    let state = run('1+1=');
    for (let i = 0; i < MAX_TAPE + 20; i += 1) state = run('=', state);
    expect(state.tape).toHaveLength(MAX_TAPE);
    expect(state.tape.at(-1)?.result).toBe(String(MAX_TAPE + 22));
  });
});

describe('plainValue', () => {
  it('copies the display without separators', () => {
    expect(plainValue(run('1234567.25'))).toBe('1234567.25');
    expect(plainValue(run('1/0='))).toBe('');
  });
});

describe('keyFromKeyboard', () => {
  it('maps the usual keys', () => {
    expect(keyFromKeyboard('7')).toEqual({ type: 'digit', digit: '7' });
    expect(keyFromKeyboard('Enter')).toEqual({ type: 'equals' });
    expect(keyFromKeyboard('*')).toEqual({ type: 'operator', operator: 'multiply' });
    expect(keyFromKeyboard('Escape')).toEqual({ type: 'clearAll' });
    expect(keyFromKeyboard('F9')).toEqual({ type: 'negate' });
  });

  it('ignores everything else, including object property names', () => {
    expect(keyFromKeyboard('a')).toBeNull();
    expect(keyFromKeyboard('__proto__')).toBeNull();
    expect(keyFromKeyboard('constructor')).toBeNull();
    expect(keyFromKeyboard('٣')).toBeNull();
    expect(keyFromKeyboard('')).toBeNull();
  });
});

describe('known answers by key sequence', () => {
  it('works chains strictly left to right', () => {
    expect(shown('2+3*4=')).toBe('20');
    expect(shown('10-2-3=')).toBe('5');
    expect(shown('100/4/5=')).toBe('5');
    expect(shown('1/3*3=')).toBe('1');
    expect(shown('2/3*3=')).toBe('2');
  });

  it('changes the operator when two are pressed in a row', () => {
    expect(shown('8*+2=')).toBe('10');
    expect(shown('8+*-/2=')).toBe('4');
  });

  it('works percent in each position', () => {
    expect(shown('50+10%=')).toBe('55');
    expect(shown('50-10%=')).toBe('45');
    expect(shown('200*10%=')).toBe('20');
    expect(shown('50%')).toBe('0.5');
    expect(shown('50%=')).toBe('0.5');
  });

  it('never shows a negative zero as a result', () => {
    expect(shown('0n=')).toBe('0');
    expect(shown('2-2=n')).toBe('0');
    expect(shown('0*5n=')).toBe('0');
    expect(shown('5-5=')).toBe('0');
  });

  it('keeps 0. while typing and drops a trailing point or zeros once used', () => {
    expect(shown('0.')).toBe('0.');
    expect(shown('.')).toBe('0.');
    expect(shown('0.10')).toBe('0.10');
    expect(shown('0.10+1=')).toBe('1.1');
    expect(shown('5.+1=')).toBe('6');
    expect(shown('00.05')).toBe('0.05');
  });

  it('stops long entries at sixteen digits, leading zeros after the point included', () => {
    expect(shown(`0.${'0'.repeat(40)}`)).toBe(`0.${'0'.repeat(16)}`);
    expect(shown(`0.${'0'.repeat(15)}1234`)).toBe(`0.${'0'.repeat(15)}1`);
    expect(shown(`${'0'.repeat(40)}7`)).toBe('7');
  });

  it('rounds results to the digits shown and switches form at the edges', () => {
    expect(shown('2/3=')).toBe('0.6666666666666667');
    expect(shown('1/1000000000=')).toBe('0.000000001');
    expect(shown('1/10000000000=')).toBe('1e-10');
    expect(shown('9999999999999999+1=')).toBe('1e+16');
    expect(shown('0.0000000000000001*0.0000000000000001=')).toBe('1e-32');
  });

  it('copies the value as shown', () => {
    expect(plainValue(run('1/3='))).toBe('0.3333333333333333');
    expect(plainValue(run('1234.50'))).toBe('1234.50');
  });

  it('recovers from divide by zero on C, CE, a digit, a point and MR', () => {
    const fault = press(run('5'), memoryAdd);
    const broken = run('1/0=', fault);
    expect(display(run('.5', broken))).toBe('0.5');
    expect(display(press(broken, memoryRecall))).toBe('5');
    expect(display(press(broken, { type: 'backspace' }))).toBe('0');
  });

  it('works memory keys from empty and after results', () => {
    expect(press(run('4'), memorySubtract).memory).toBe('-4');
    expect(press(run('2+3='), memoryAdd).memory).toBe('5');
    expect(press(initialState, memoryClear).memory).toBeNull();
    expect(display(run('+1=', press(press(run('6'), memoryAdd), memoryRecall)))).toBe('7');
  });

  it('keeps tape lines in order and copies them as shown', () => {
    const state = run('1+2=*3=');
    expect(state.tape.map((line) => `${line.left} ${line.right} ${line.result}`)).toEqual([
      '1 2 3',
      '3 3 9',
    ]);
  });
});
